/**
 * Cotton wool as a body (RND-230): a dense wad nothing shows through, and round it fine fibres that lie along its skin and stand a little off
 * it, so that its rim gets thin over a millimetre or two. What it is made of is worked out here, once for all views: the wad is a field of
 * distances (soft lumps run together, dented and folded), made a skin by cottonMesh for 3D paper and for a photo, and heights by cottonRelief
 * for Standard (cottonSprite.ts).
 *
 * Looked at in open photos of cotton balls and torn wool: few, broad, blunt lumps with grey folds between them, no single hair to be seen on
 * the wad itself, a narrow haze all round, and here and there a wisp drawn out of it, the way its fibres run.
 *
 * Its own frame is the pom-pom's (pompom.ts): mm at scale 1, x and y as on the card (y down), z up from what it stands on.
 */
import { finish } from '../util/steps';
import { mulberry32 } from '../util/random';
import { Soup, add, cross, unit, type PomPart, type V3 } from './pompom';

export interface CottonLook {
  /** Across, with its haze. */
  sizeMm: number;
  seed: number;
  /** 1 - the skill of who pulled it off and glued it on. */
  slop: number;
  /** Laid along a line, mm. */
  path?: readonly (readonly [number, number])[];
}

/** A blunt lump: half its length, width and height, and which way it lies. */
interface Lump { at: V3; half: V3; cos: number; sin: number }
/** Drawn out of the wad: from where, which way, how long, how wide where it starts. */
interface Wisp { at: V3; way: number; long: number; wide: number }

export interface CottonForm { W: number; top: number; lumps: Lump[]; wisps: Wisp[]; /** Which way its fibres were combed, by where on it. */ comb: (x: number, y: number) => number }

/** How high its lumps are made, mm. Run together they stand a little higher, never higher than craftTopMm (model.ts) says. */
const topOf = (W: number): number => Math.min(6.9, 0.27 * W + 0.8);

const lump = (at: V3, half: V3, way: number): Lump => ({ at, half, cos: Math.cos(way), sin: Math.sin(way) });

/** Points every `step` mm along a line, and which way it goes there. */
function along(path: NonNullable<CottonLook['path']>, step: number): { x: number; y: number; way: number }[] {
  const out: { x: number; y: number; way: number }[] = [];
  let owed = 0;
  for (let i = 1; i < path.length; i++) {
    const [ax, ay] = path[i - 1], dx = path[i][0] - ax, dy = path[i][1] - ay, l = Math.hypot(dx, dy);
    for (; owed <= l && l > 0; owed += step) out.push({ x: ax + (dx * owed) / l, y: ay + (dy * owed) / l, way: Math.atan2(dy, dx) });
    owed -= l;
  }
  return out.length ? out : [{ x: path[0][0], y: path[0][1], way: 0 }];
}

export function cottonForm(look: CottonLook): CottonForm {
  const rnd = mulberry32(look.seed ^ 0x2c0770), { sizeMm: W, slop } = look, top = topOf(W) * (1 - 0.16 * slop * rnd()), lumps: Lump[] = [], wisps: Wisp[] = [];
  const pulled = (x: number, y: number, way: number): void => {
    const long = W * (0.07 + 0.15 * rnd() * rnd()) * (0.8 + 0.5 * slop), wide = W * (0.05 + 0.05 * rnd()), z = top * (0.16 + 0.16 * rnd());
    wisps.push({ at: [x, y, z], way, long, wide });
    // (its own wad ends well before its fibres do)
    lumps.push(lump([x, y, z], [0.3 * long + 0.7 * wide, 0.7 * wide, 0.7 * Math.min(wide, 0.16 * top + 0.2)], way));
  };
  let comb: CottonForm['comb'];
  if (look.path && look.path.length > 1) {
    const line = along(look.path, 0.26 * W), n = line.length;
    line.forEach((p, i) => {
      const end = 0.62 + 0.38 * Math.sin((Math.PI * (i + 0.5)) / n) ** 0.6, off = W * (0.05 + 0.1 * slop) * (2 * rnd() - 1), r = W * (0.24 + 0.06 * rnd()) * end * (1 + 0.3 * slop * (rnd() - 0.5)), c = 0.5 * top * end * (0.8 + 0.25 * rnd());
      lumps.push(lump([p.x - Math.sin(p.way) * off, p.y + Math.cos(p.way) * off, 0.8 * c], [1.15 * r, r, c], p.way + 0.7 * (rnd() - 0.5)));
      if (rnd() < 0.18 + 0.25 * slop) { const s = rnd() < 0.5 ? -1 : 1; pulled(p.x - Math.sin(p.way) * s * 0.9 * r, p.y + Math.cos(p.way) * s * 0.9 * r, p.way + s * (0.5 + 0.8 * rnd())); }
    });
    const a = line[0], b = line[n - 1];
    pulled(a.x, a.y, a.way + Math.PI);
    pulled(b.x, b.y, b.way);
    comb = (x, y) => { let best = Infinity, way = 0; for (const p of line) { const d = (p.x - x) ** 2 + (p.y - y) ** 2; if (d < best) { best = d; way = p.way; } } return way; };
  } else {
    const way = Math.PI * rnd(), long = 0.47 * W, wide = long / (1.06 + (0.32 + 0.2 * slop) * rnd()), c = Math.cos(way), s = Math.sin(way), to = (u: number, v: number, z: number): V3 => [c * u - s * v, s * u + c * v, z];
    lumps.push(lump([0, 0, 0.42 * top], [0.8 * long, 0.8 * wide, 0.56 * top], way));
    const n = 5 + Math.floor(3 * rnd()), start = 6.283 * rnd();
    for (let k = 0; k < n; k++) {
      const q = start + (6.283 * (k + 0.55 * (rnd() - 0.5))) / n, r = wide * (0.32 + 0.2 * rnd()), h = top * (0.26 + 0.2 * rnd());
      lumps.push(lump(to(Math.cos(q) * (long - r) * (0.92 + 0.1 * rnd()), Math.sin(q) * (wide - r) * (0.92 + 0.1 * rnd()), h * (0.85 + 0.35 * rnd())), [r * (1 + 0.35 * rnd()), r, h], way + 6.283 * rnd()));
    }
    // (it was torn off a roll: what is drawn out goes the way the fibres run)
    const tails = 1 + Math.floor((1.7 + slop) * rnd());
    for (let k = 0; k < tails; k++) { const q = (k % 2 ? Math.PI : 0) + 1.7 * (rnd() - 0.5), [x, y] = to(Math.cos(q) * 0.86 * long, Math.sin(q) * 0.86 * wide, 0); pulled(x, y, way + q + 0.7 * (rnd() - 0.5)); }
    comb = () => way;
  }
  // (a small child leaves bits of it where they should not be)
  if (slop > 0.84) for (let k = 0, main = lumps.length; k < 3; k++) {
    const from = lumps[Math.floor(rnd() * main)].at, q = 6.283 * rnd(), d = W * (0.5 + 0.35 * rnd()), r = Math.min(0.35 * top, W * (0.05 + 0.05 * rnd()));
    lumps.push(lump([from[0] + Math.cos(q) * d, from[1] + Math.sin(q) * d, 0.7 * r], [1.3 * r, r, 0.9 * r], 6.283 * rnd()));
  }
  return { W, top, lumps, wisps, comb };
}

/** Smooth chance in space, -1..1, one swing in about 1. */
function noise3(x: number, y: number, z: number, seed: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), f = (t: number): number => t * t * (3 - 2 * t), u = f(x - xi), v = f(y - yi), w = f(z - zi);
  const h = (i: number, j: number, k: number): number => { let n = Math.imul(xi + i, 374761393) ^ Math.imul(yi + j, 668265263) ^ Math.imul(zi + k, 2147483629) ^ Math.imul(seed + 1, 1274126177); n = Math.imul(n ^ (n >>> 13), 1103515245); return ((n ^ (n >>> 16)) >>> 0) / 2147483648 - 1; };
  const row = (j: number, k: number): number => { const a = h(0, j, k); return a + (h(1, j, k) - a) * u; }, side = (k: number): number => { const a = row(0, k); return a + (row(1, k) - a) * v; }, a = side(0);
  return a + (side(1) - a) * w;
}

/** The lumps of wool do not grow with the wad: beyond this size it has more of them, not larger ones. */
const LUMPY = 32;

/** The wad's skin lies this far inside the field's: the fibres have the rest. */
const inset = (W: number): number => Math.min(0.6, 0.03 * W);

/** How far a point is from the skin of the wad, mm, on a grid (below 0: inside). */
export interface CottonField { x0: number; y0: number; z0: number; cell: number; nx: number; ny: number; nz: number; f: Float32Array }

/** No more cells than this: a long drift is made of larger ones. */
const MOST_CELLS = 420000;
const FAR = 1e3;

export const cottonField = (form: CottonForm, seed: number, fine: number): CottonField => finish(cottonFieldSteps(form, seed, fine));
function* cottonFieldSteps(form: CottonForm, seed: number, fine: number): Generator<void, CottonField> {
  const { top, lumps } = form, W = Math.min(LUMPY, form.W), blend = 0.13 * W, pad = blend + 0.06 * W + 0.6;
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  const reach = lumps.map((l) => [Math.hypot(l.half[0] * l.cos, l.half[1] * l.sin), Math.hypot(l.half[0] * l.sin, l.half[1] * l.cos)]);
  lumps.forEach((l, i) => { x0 = Math.min(x0, l.at[0] - reach[i][0]); x1 = Math.max(x1, l.at[0] + reach[i][0]); y0 = Math.min(y0, l.at[1] - reach[i][1]); y1 = Math.max(y1, l.at[1] + reach[i][1]); });
  x0 -= pad; y0 -= pad; x1 += pad; y1 += pad;
  const high = top + pad, cell = Math.max(fine, Math.cbrt(((x1 - x0) * (y1 - y0) * high) / MOST_CELLS)), nx = Math.ceil((x1 - x0) / cell) + 2, ny = Math.ceil((y1 - y0) / cell) + 2, nz = Math.ceil(high / cell) + 3, z0 = -1.5 * cell;
  const f = new Float32Array(nx * ny * nz).fill(FAR);
  for (const [q, l] of lumps.entries()) {
    yield;
    const [a, b, c] = l.half, i0 = Math.max(0, Math.floor((l.at[0] - reach[q][0] - pad - x0) / cell)), i1 = Math.min(nx - 1, Math.ceil((l.at[0] + reach[q][0] + pad - x0) / cell)), j0 = Math.max(0, Math.floor((l.at[1] - reach[q][1] - pad - y0) / cell)), j1 = Math.min(ny - 1, Math.ceil((l.at[1] + reach[q][1] + pad - y0) / cell));
    for (let k = 0; k < nz; k++) { const z = (z0 + k * cell - l.at[2]) / c; for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const X = x0 + i * cell - l.at[0], Y = y0 + j * cell - l.at[1], u = (X * l.cos + Y * l.sin) / a, v = (Y * l.cos - X * l.sin) / b, r = Math.sqrt(u * u + v * v + z * z), g = Math.sqrt((u / a) ** 2 + (v / b) ** 2 + (z / c) ** 2);
      const d = g > 1e-6 ? (r * (r - 1)) / g : -Math.min(a, b, c), o = k * nx * ny + j * nx + i, was = f[o], t = Math.max(0, blend - Math.abs(was - d)) / blend;
      f[o] = Math.min(was, d) - 0.25 * t * t * blend;
    } }
  }
  // its dents, the folds it was given when it was torn off, and the unevenness of wool; cut off where it is glued down
  const dent = 0.034 * W, swing = 3 / W, fold = 0.045 * W, folds = 1.7 / W, fluff = 0.3 * Math.min(1, W / 18), under = inset(form.W);
  for (let k = 0, o = 0; k < nz; k++) { if (k % 8 === 0) yield; const z = z0 + k * cell; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++, o++) {
    if (Math.abs(f[o]) < 0.16 * W) {
      // (turned: the squares of the chance lie across the card's own directions)
      const X = x0 + i * cell, Y = y0 + j * cell, x = 0.77 * X + 0.55 * Y + 0.33 * z, y = 0.8 * Y - 0.57 * X + 0.2 * z, n = 1 - Math.abs(noise3(x * folds, y * folds, z * folds, seed + 5));
      f[o] += dent * noise3(x * swing, y * swing, z * swing, seed) + fold * n ** 9 + fluff * noise3(x * 0.42, y * 0.42, z * 0.42, seed + 9);
    }
    f[o] = Math.max(f[o], -z - under);
  } }
  return { x0, y0, z0, cell, nx, ny, nz, f };
}

/** The skin where the field is `at`: one corner in every cell it goes through. */
function* skinOf(q: CottonField, at: number): Generator<void, { p: number[]; n: number[]; index: number[] }> {
  const { nx, ny, nz, f, cell } = q, p: number[] = [], n: number[] = [], index: number[] = [], corner = new Int32Array(nx * ny * nz).fill(-1), dy = nx, dz = nx * ny, steps = [0, 1, dy, dy + 1, dz, dz + 1, dz + dy, dz + dy + 1];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    if (!i && !j && k % 2 === 1) yield;
    const o = k * dz + j * dy + i;
    let inside = 0;
    for (const s of steps) if (f[o + s] < at) inside++;
    if (!inside || inside === 8) continue;
    let [x, y, z, m] = [0, 0, 0, 0];
    for (let a = 0; a < 8; a++) for (let b = 0; b < 3; b++) {
      if (a & (1 << b)) continue;
      const c = a | (1 << b), v = f[o + steps[a]] - at, w = f[o + steps[c]] - at;
      if (v < 0 === w < 0) continue;
      const t = v / (v - w);
      x += (a & 1) + (b === 0 ? t : 0); y += ((a >> 1) & 1) + (b === 1 ? t : 0); z += (a >> 2) + (b === 2 ? t : 0); m++;
    }
    x /= m; y /= m; z /= m;
    corner[o] = p.length / 3;
    p.push(q.x0 + (i + x) * cell, q.y0 + (j + y) * cell, q.z0 + (k + z) * cell);
    const v = steps.map((s) => Math.min(f[o + s], 4)), mix = (a: number, b: number, c: number, d: number, s: number, t: number): number => (a + (b - a) * s) * (1 - t) + (c + (d - c) * s) * t;
    n.push(...unit([mix(v[1] - v[0], v[3] - v[2], v[5] - v[4], v[7] - v[6], y, z), mix(v[2] - v[0], v[3] - v[1], v[6] - v[4], v[7] - v[5], x, z), mix(v[4] - v[0], v[5] - v[1], v[6] - v[2], v[7] - v[3], x, y)]));
  }
  // (four cells meet along every edge the skin goes through)
  yield;
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    if (i === 1 && j === 1 && k % 4 === 0) yield;
    const o = k * dz + j * dy + i, here = f[o] < at;
    for (const [s, u, v] of [[1, dy, dz], [dy, dz, 1], [dz, 1, dy]]) {
      if (here === f[o + s] < at) continue;
      const a = corner[o - u - v], b = corner[o - v], c = corner[o], d = corner[o - u];
      if (a < 0 || b < 0 || c < 0 || d < 0) continue;
      if (here) index.push(a, b, c, a, c, d); else index.push(a, c, b, a, d, c);
    }
  }
  return { p, n, index };
}

/** One loose fibre: its line, the way the skin under it looks, how light it is; `stray`: one of those that got away. */
export interface CottonFibre { line: V3[]; up: V3; tone: number; stray: boolean }

/** Fibres on the wad's skin, `each` for every mm2 of it, in `parts` straight bits; then those of its wisps. The side it is glued by has none. */
export function* cottonFibres(look: CottonLook, form: CottonForm, skin: { p: number[]; n: number[]; index: number[] }, each: number, parts: number): Generator<CottonFibre> {
  const rnd = mulberry32(look.seed ^ 0x71b3), { W } = form, { p, n, index } = skin, deep = inset(W), mean = Math.min(2.8, 1.3 + 0.07 * W), bend = 0.4 / (0.6 * W), haze = 0.3 * Math.min(1, 0.3 + W / 34);
  const any = (): number => 2 * rnd() - 1;
  /** A crimped line from `at`: `run` and `side` in the skin, `up` off it. */
  const walk = (at: V3, run: V3, side: V3, up: V3, long: number, curl: number, rise: (d: number) => number): V3[] => {
    const line: V3[] = [], step = long / parts;
    let way = -0.5 * curl, x = 0, y = 0;
    for (let k = 0; k <= parts; k++) {
      const q = add(add(add(at, run, x), side, y), up, rise(k * step) + 0.05 * any());
      line.push([q[0], q[1], Math.max(0.06, q[2])]);
      way += curl / parts + 0.55 * any();
      x += step * Math.cos(way);
      y += step * Math.sin(way);
    }
    return line;
  };
  let owed = rnd();
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [3 * index[t], 3 * index[t + 1], 3 * index[t + 2]], e: V3 = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]], g: V3 = [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]], area = 0.5 * Math.hypot(...cross(e, g));
    if (n[a + 2] < -0.55 || p[a + 2] < 0.15) continue;
    // (the rim is where they are seen one by one: more of them on its sides, fewer on its top)
    for (owed += area * each * (n[a + 2] > 0.8 ? 0.65 : 1.35); owed >= 1; owed--) {
      let u = rnd(), v = rnd();
      if (u + v > 1) { u = 1 - u; v = 1 - v; }
      const up = unit([n[a] + (n[b] - n[a]) * u + (n[c] - n[a]) * v, n[a + 1] + (n[b + 1] - n[a + 1]) * u + (n[c + 1] - n[a + 1]) * v, n[a + 2] + (n[b + 2] - n[a + 2]) * u + (n[c + 2] - n[a + 2]) * v]), at = add(add([p[a], p[a + 1], p[a + 2]], e, u), g, v);
      // (matted: most lie roughly the way it was combed, many across)
      const q = form.comb(at[0], at[1]) + 1.4 * any(), run0: V3 = [Math.cos(q) + 0.35 * any(), Math.sin(q) + 0.35 * any(), 0.6 * any()], k = run0[0] * up[0] + run0[1] * up[1] + run0[2] * up[2], run = unit(add(run0, up, -k)), side = cross(up, run);
      const stray = rnd() < 0.02 + 0.02 * look.slop, long = mean * (stray ? 0.7 + 1.1 * rnd() : 0.5 + rnd()), curl = (stray ? 3.2 : 2.7) * any();
      // (close together in the wad's skin, ever fewer of them further out; one end up, one end in: seen from the side they are a haze, not a line)
      const lift = -0.08 + 1.1 * deep * rnd() ** 1.4 + 0.85 * haze * Math.min(3, -Math.log(1 - rnd())), off = 0.1 + 0.4 * rnd(), tilt = 0.42 * any();
      yield { line: stray ? walk(at, run, side, up, long, curl, (d) => 0.5 * deep + off * d * (1.2 - 0.75 * (d / long))) : walk(add(at, run, -0.5 * long), run, side, up, long, curl, (d) => lift + tilt * (d - 0.5 * long) - bend * (d - 0.5 * long) ** 2), up, tone: 0.93 + 0.1 * rnd(), stray };
    }
  }
  for (const w of form.wisps) for (let i = Math.round(5 * each * w.wide * (w.long + w.wide) + 10); i > 0; i--) {
    // (close together where they leave the wad; few of them reach its end)
    const across = w.wide * 1.1 * any(), way = w.way + 0.35 * any() - (0.25 * across) / w.wide, long = w.long * (0.5 + 0.6 * rnd()), from = (0.9 * w.long + w.wide) * rnd() ** 1.4 - 0.5 * w.long, c = Math.cos(way), s = Math.sin(way), z = w.at[2] * (0.3 + 1.5 * rnd()), low = Math.min(1, Math.max(0, from / (w.long + w.wide)));
    yield { line: walk([w.at[0] - Math.sin(w.way) * across + Math.cos(w.way) * from, w.at[1] + Math.cos(w.way) * across + Math.sin(w.way) * from, z * (1 - 0.6 * low)], [c, s, 0], [-s, c, 0], [0, 0, 1], long, 1.6 * any(), (d) => 0.1 - (0.25 * z * d) / long), up: [0, 0, 1], tone: 0.93 + 0.1 * rnd(), stray: false };
  }
}

/** How fine: cells of the skin, mm; fibres for a mm2 of it, how wide, mm, and in how many bits; `most`: no more fibres than that (they are so much wider then). */
export const COTTON_FINE = { photo: { cell: 0.42, each: 28, hairMm: 0.017, parts: 4, most: 40000 }, live: { cell: 0.85, each: 6, hairMm: 0.05, parts: 3, most: 7000 } };

/** The wad as shapes: its skin, and its fibres as thin strips with one side, for the renderer to give the other. */
export const cottonMesh = (look: CottonLook, fine: (typeof COTTON_FINE)['photo']): { inside: PomPart; fur: PomPart } => finish(cottonMeshSteps(look, fine));
/** cottonMesh() in small parts. */
export function* cottonMeshSteps(look: CottonLook, fine: (typeof COTTON_FINE)['photo']): Generator<void, { inside: PomPart; fur: PomPart }> {
  const form = cottonForm(look), field = yield* cottonFieldSteps(form, look.seed, fine.cell);
  yield;
  const skin = yield* skinOf(field, -inset(form.W)), { p, index } = skin, fur = new Soup();
  yield;
  let area = 0;
  for (let t = 0; t < index.length; t += 3) { const [a, b, c] = [3 * index[t], 3 * index[t + 1], 3 * index[t + 2]]; area += 0.5 * Math.hypot(...cross([p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]], [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]])); }
  // (a small tuft is mostly rim, and is looked at from nearer: its fibres are finer and closer)
  const small = 1 + 0.6 * Math.min(1, Math.max(0, (22 - look.sizeMm) / 10)), each = fine.each * small, fewer = Math.min(1, fine.most / (area * each)), hairMm = fine.hairMm / Math.sqrt(fewer * small), turn = mulberry32(look.seed ^ 0x1d3f);
  let some = 0;
  for (const f of cottonFibres(look, form, skin, each * fewer, fine.parts)) {
    if (++some % 2000 === 0) yield;
    const w = hairMm * (f.stray ? 0.6 : 0.8 + 0.4 * turn()), t = Math.PI * turn(), last = f.line.length - 1, from = add(f.line[last >> 1], f.up, -4);
    for (let k = 0; k < last; k++) {
      const run = unit(add(f.line[k + 1], f.line[k], -1)), u = unit(cross(run, Math.abs(run[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), v = cross(run, u), side = add([u[0] * Math.cos(t), u[1] * Math.cos(t), u[2] * Math.cos(t)], v, Math.sin(t));
      fur.strip(f.line[k], f.line[k + 1], side, side, w, k + 1 === last ? 0 : w, f.tone, 0.9 + (0.1 * k) / last, 0.9 + (0.1 * (k + 1)) / last, from);
    }
  }
  yield;
  const shade = new Float32Array((2 * p.length) / 3).fill(1);
  return { inside: { position: Float32Array.from(p), normal: Float32Array.from(skin.n), index: Uint32Array.from(index), shade }, fur: fur.part() };
}

/** Seen from above, for a picture: how far inside the wad's outline a place is (below 0: in it) and how high its top is there, mm; and its fibres. */
export function cottonRelief(look: CottonLook, each: number): { box: [number, number, number, number]; at: (x: number, y: number) => [number, number]; fibres: CottonFibre[]; form: CottonForm } {
  const form = cottonForm(look), q = cottonField(form, look.seed, 0.5), { nx, ny, nz, f, cell } = q, least = new Float32Array(nx * ny).fill(FAR), high = new Float32Array(nx * ny);
  for (let o = 0; o < nx * ny; o++) for (let k = nz - 1; k >= 0; k--) {
    const v = f[k * nx * ny + o];
    // (the cut at the card is not its outline)
    if (q.z0 + k * cell > 0.4) least[o] = Math.min(least[o], v);
    if (v < 0 && !high[o]) { const w = f[(k + 1) * nx * ny + o] ?? 1; high[o] = q.z0 + (k + v / (v - w)) * cell; }
  }
  const at = (x: number, y: number): [number, number] => {
    const u = Math.min(nx - 1.001, Math.max(0, (x - q.x0) / cell)), v = Math.min(ny - 1.001, Math.max(0, (y - q.y0) / cell)), i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j, o = j * nx + i, mix = (a: Float32Array): number => (a[o] * (1 - s) + a[o + 1] * s) * (1 - t) + (a[o + nx] * (1 - s) + a[o + nx + 1] * s) * t;
    return [mix(least), mix(high)];
  };
  return { box: [q.x0, q.y0, q.x0 + (nx - 1) * cell, q.y0 + (ny - 1) * cell], at, fibres: [...cottonFibres(look, form, finish(skinOf(q, -inset(form.W))), each, 4)], form };
}
