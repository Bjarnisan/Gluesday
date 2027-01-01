/**
 * Tape over poked holes in a photo (docs/HOLES.md, holes of version 2): the strip goes down with the paper it sticks to. It is lowered by just as much as
 * the sheets under it gave way (their surface before the holes less their surface after), never steeper than tape bends, and nowhere more: so it can not
 * come under the paper. Its opening is in its outline already (build/tapeHoles.ts). Here the strip only gets finer round the holes, and bent.
 */
import { isPaperTape } from '../../holes/tapeForm';
import type { PlacedHole } from '../../holes/whole';
import type { RtMaterial, RtMesh } from '../scene';

/** Grid of the heights, mm; the finest and the widest side of a triangle near a hole, and at most so many triangles for a strip. */
const CELL = 0.05, FINE = 0.1, MOST = 700_000;
/** The strip stays so much higher over a dent than it did over flat paper, mm. */
const GAP = 0.012;
/** So steep at the most: tape of paper creases, plastic is drawn into a round lip. */
const STEEP = { paper: 1.0, film: 1.35 };
const NONE = -1e9;

interface Grid { x0: number; y0: number; w: number; h: number }

/** The highest point of these meshes over every cell. */
function* tops(meshes: readonly RtMesh[], g: Grid): Generator<void, Float32Array> {
  const out = new Float32Array(g.w * g.h).fill(NONE), x1 = g.x0 + g.w * CELL, y1 = g.y0 + g.h * CELL;
  for (const m of meshes) {
    yield;
    const P = m.positions, I = m.indices;
    for (let i = 0; i < I.length; i += 3) {
      const a = 3 * I[i], b = 3 * I[i + 1], c = 3 * I[i + 2], ax = P[a], ay = P[a + 1], bx = P[b], by = P[b + 1], cx = P[c], cy = P[c + 1];
      const u0 = Math.min(ax, bx, cx), u1 = Math.max(ax, bx, cx), v0 = Math.min(ay, by, cy), v1 = Math.max(ay, by, cy);
      if (u1 < g.x0 || u0 > x1 || v1 < g.y0 || v0 > y1) continue;
      const det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay), top = Math.max(P[a + 2], P[b + 2], P[c + 2]);
      // (one that stands upright or is smaller than a cell counts where it is, with its highest corner)
      if (Math.abs(det) < 1e-9 || (u1 - u0 < CELL && v1 - v0 < CELL)) {
        const p = Math.floor((0.5 * (u0 + u1) - g.x0) / CELL), q = Math.floor((0.5 * (v0 + v1) - g.y0) / CELL);
        if (p >= 0 && q >= 0 && p < g.w && q < g.h) out[q * g.w + p] = Math.max(out[q * g.w + p], top);
        continue;
      }
      const i0 = Math.max(0, Math.ceil((u0 - g.x0) / CELL - 0.5)), i1 = Math.min(g.w - 1, Math.floor((u1 - g.x0) / CELL - 0.5)), j0 = Math.max(0, Math.ceil((v0 - g.y0) / CELL - 0.5)), j1 = Math.min(g.h - 1, Math.floor((v1 - g.y0) / CELL - 0.5));
      for (let q = j0; q <= j1; q++) for (let p = i0; p <= i1; p++) {
        const x = g.x0 + (p + 0.5) * CELL - ax, y = g.y0 + (q + 0.5) * CELL - ay, v = (x * (cy - ay) - (cx - ax) * y) / det, w = ((bx - ax) * y - x * (by - ay)) / det;
        if (v < -1e-6 || w < -1e-6 || v + w > 1 + 1e-6) continue;
        const z = P[a + 2] + v * (P[b + 2] - P[a + 2]) + w * (P[c + 2] - P[a + 2]);
        if (z > out[q * g.w + p]) out[q * g.w + p] = z;
      }
    }
  }
  return out;
}

/** Nowhere steeper than `steep`, and nowhere more than it was. */
function gentle(d: Float32Array, g: Grid, steep: number): void {
  const a = steep * CELL, b = a * Math.SQRT2, { w, h } = g;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const o = j * w + i;
    if (i) d[o] = Math.min(d[o], d[o - 1] + a);
    if (j) { d[o] = Math.min(d[o], d[o - w] + a); if (i) d[o] = Math.min(d[o], d[o - w - 1] + b); if (i + 1 < w) d[o] = Math.min(d[o], d[o - w + 1] + b); }
  }
  for (let j = h - 1; j >= 0; j--) for (let i = w - 1; i >= 0; i--) {
    const o = j * w + i;
    if (i + 1 < w) d[o] = Math.min(d[o], d[o + 1] + a);
    if (j + 1 < h) { d[o] = Math.min(d[o], d[o + w] + a); if (i) d[o] = Math.min(d[o], d[o + w - 1] + b); if (i + 1 < w) d[o] = Math.min(d[o], d[o + w + 1] + b); }
  }
}
/** The least, then the mean of `r` cells round each: smoother, and still nowhere more. */
function soft(d: Float32Array, g: Grid, r: number): Float32Array {
  const { w, h } = g;
  let from = d;
  for (const mean of [false, true]) for (const [dx, dy] of [[1, 0], [0, 1]]) {
    const to = new Float32Array(w * h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      let v = mean ? 0 : Infinity;
      for (let t = -r; t <= r; t++) { const q = from[Math.min(h - 1, Math.max(0, j + t * dy)) * w + Math.min(w - 1, Math.max(0, i + t * dx))]; v = mean ? v + q / (2 * r + 1) : Math.min(v, q); }
      to[j * w + i] = v;
    }
    from = to;
  }
  return from;
}

/** Splits triangles until no side is longer than `most` says for its middle. Neighbours split a shared side alike, so nothing gapes. */
function finer(m: RtMesh, most: (x: number, y: number) => number): RtMesh {
  const P = Array.from(m.positions), N = Array.from(m.normals), U = m.uvs ? Array.from(m.uvs) : null, mids = new Map<number, number>();
  let I = Array.from(m.indices), split = true;
  const long = (a: number, b: number): boolean => { const x = P[3 * a] - P[3 * b], y = P[3 * a + 1] - P[3 * b + 1], q = most(0.5 * (P[3 * a] + P[3 * b]), 0.5 * (P[3 * a + 1] + P[3 * b + 1])); return x * x + y * y > q * q; };
  const mid = (a: number, b: number): number => {
    const key = Math.min(a, b) * 67108864 + Math.max(a, b);
    let v = mids.get(key);
    if (v === undefined) {
      mids.set(key, (v = P.length / 3));
      for (let e = 0; e < 3; e++) { P.push(0.5 * (P[3 * a + e] + P[3 * b + e])); N.push(0.5 * (N[3 * a + e] + N[3 * b + e])); }
      if (U) for (let e = 0; e < 2; e++) U.push(0.5 * (U[2 * a + e] + U[2 * b + e]));
    }
    return v;
  };
  for (let round = 0; round < 12 && split && I.length < 3 * MOST; round++) {
    split = false;
    const to: number[] = [];
    for (let i = 0; i < I.length; i += 3) {
      let a = I[i], b = I[i + 1], c = I[i + 2], ab = long(a, b), bc = long(b, c), ca = long(c, a);
      const n = +ab + +bc + +ca;
      if (!n) { to.push(a, b, c); continue; }
      split = true;
      if (n === 3) { const p = mid(a, b), q = mid(b, c), r = mid(c, a); to.push(a, p, r, p, b, q, r, q, c, p, q, r); continue; }
      // (turned until its first side is split, and with two the last is not)
      while (!(ab && !ca)) [a, b, c, ab, bc, ca] = [b, c, a, bc, ca, ab];
      const p = mid(a, b);
      if (n === 1) to.push(a, p, c, p, b, c);
      else { const q = mid(b, c); to.push(p, b, q, a, p, q, a, q, c); }
    }
    I = to;
  }
  return { ...m, positions: new Float32Array(P), normals: new Float32Array(N), ...(U ? { uvs: new Float32Array(U) } : {}), indices: Uint32Array.from(I) };
}

/**
 * Without the slivers that an outline leaves: flat they had no width and no ray met one; bent they stand upright, and a skin whose picture has no width
 * there gives no light but nonsense.
 */
function whole(P: Float32Array, I: Uint32Array): Uint32Array {
  const kept: number[] = [];
  for (let i = 0; i < I.length; i += 3) {
    const a = 3 * I[i], b = 3 * I[i + 1], c = 3 * I[i + 2], ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1];
    if (Math.abs(ux * vy - uy * vx) > 0.0005 * Math.max(Math.hypot(ux, uy), Math.hypot(vx, vy), Math.hypot(ux - vx, uy - vy), 0.002)) kept.push(I[i], I[i + 1], I[i + 2]);
  }
  return Uint32Array.from(kept);
}

export interface TapeOn { id: string; holes: readonly PlacedHole[] }
/**
 * `before`: every mesh as it was before the paper was poked; `meshes`: as they are now, and changed here. `hair`: this material is loose fibres.
 */
export function* tapeDown(strips: readonly TapeOn[], before: readonly RtMesh[], meshes: RtMesh[], materials: RtMaterial[], hair: (m: RtMesh) => boolean): Generator<void, void> {
  // (sheets are in the list from the card up)
  const order = new Map<string, number>();
  for (const m of before) if (m.layerId && !order.has(m.layerId)) order.set(m.layerId, order.size);
  const tapes = new Set(strips.map((s) => s.id));
  for (const { id, holes } of [...strips].sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0))) {
    const mine = order.get(id), all = holes.filter((h) => h.tape);
    if (mine === undefined || !all.length) continue;
    const size = (h: PlacedHole): number => Math.sqrt(Math.abs(h.m[0] * h.m[3] - h.m[1] * h.m[2])), far = all.map((h) => h.tape!.form.reach * size(h) + 0.6), paper = isPaperTape(all[0].tape!.kind);
    const x0 = Math.min(...all.map((h, i) => h.x - far[i])), y0 = Math.min(...all.map((h, i) => h.y - far[i])), x1 = Math.max(...all.map((h, i) => h.x + far[i])), y1 = Math.max(...all.map((h, i) => h.y + far[i]));
    const g: Grid = { x0, y0, w: Math.ceil((x1 - x0) / CELL), h: Math.ceil((y1 - y0) / CELL) };
    // (on another strip it goes down with that one: Poke.onTape. Those are down already, for they come first)
    const onTape = all.some((h) => h.tape!.form.on > 0), below = (m: RtMesh): boolean => !!m.layerId && m.layerId !== id && (order.get(m.layerId) ?? 1e9) < mine && (!materials[m.material].film || (onTape && tapes.has(m.layerId))) && !hair(m);
    const was = yield* tops(before.filter(below), g), now = yield* tops(meshes.filter(below), g), d = new Float32Array(g.w * g.h);
    for (let o = 0; o < d.length; o++) d[o] = was[o] === NONE ? 0 : now[o] === NONE ? 1e3 : was[o] - now[o];
    yield;
    gentle(d, g, paper ? STEEP.paper : STEEP.film);
    const low = soft(d, g, paper ? 1 : 2), calm = soft(d, g, 3), rims = all.map((h) => h.tape!.form.r * size(h));
    yield;
    // how far every cell is from the nearest rim, and by how much the strip is lower there
    const rim = new Float32Array(g.w * g.h), deep = new Float32Array(g.w * g.h);
    for (let q = 0, o = 0; q < g.h; q++) for (let p = 0; p < g.w; p++, o++) {
      const x = g.x0 + (p + 0.5) * CELL, y = g.y0 + (q + 0.5) * CELL;
      let v = 1e9, up = 0, near = false;
      for (let i = 0; i < all.length; i++) {
        const X = x - all[i].x, Y = y - all[i].y, l = Math.sqrt(X * X + Y * Y);
        if (l - rims[i] < v) v = l - rims[i];
        if (l >= far[i]) continue;
        near = true;
        // (its own small creases, from the middle of the hole and in the hole's own frame)
        const { form, creaseAt } = all[i].tape!, [a, b, c, e] = all[i].m, det = a * e - b * c, u = (e * X - b * Y) / det, w = (a * Y - c * X) / det;
        if (Math.hypot(u, w) < form.reach) up += creaseAt(u, w);
      }
      rim[o] = v;
      if (!near) continue;
      // (away from the rim it spans what is small: the seam between two dents showed on the tape as a row of beads)
      const k = Math.min(1, Math.max(0, (v - 0.2) / 1.1)), z = low[o] * (1 - k) + calm[o] * k;
      deep[o] = z - Math.min(GAP, Math.max(0, 0.5 * z)) - up;
    }
    yield;
    const down = (x: number, y: number): number => {
      const u = (x - g.x0) / CELL - 0.5, v = (y - g.y0) / CELL - 0.5;
      if (u < 0 || v < 0 || u >= g.w - 1 || v >= g.h - 1) return 0;
      const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, o = j * g.w + i;
      return (deep[o] * (1 - a) + deep[o + 1] * a) * (1 - b) + (deep[o + g.w] * (1 - a) + deep[o + g.w + 1] * a) * b;
    };
    /** How far from the nearest hole's rim, less 0.9 mm. */
    const near = (x: number, y: number): number => {
      const p = Math.floor((x - g.x0) / CELL), q = Math.floor((y - g.y0) / CELL);
      if (p >= 0 && q >= 0 && p < g.w && q < g.h) return rim[q * g.w + p] - 0.9;
      return all.reduce((v, h, i) => Math.min(v, Math.hypot(x - h.x, y - h.y) - rims[i]), 1e9) - 0.9;
    };
    const most = (x: number, y: number): number => { const v = near(x, y); return v < 0 ? FINE : FINE + 0.4 * v; };
    const strip: number[] = [];
    for (const [i, m] of meshes.entries()) {
      if (m.layerId !== id) continue;
      yield;
      const film = !!materials[m.material].film, f = film ? finer(m, most) : m, P = f.positions.slice(), N = f.normals.slice(), e = 0.5 * CELL;
      for (let k = 0; k < P.length; k += 3) {
        const x = P[k], y = P[k + 1], z = down(x, y);
        if (z === 0) continue;
        P[k + 2] = Math.max(0.012, P[k + 2] - z);
        if (!film) continue;
        const up = N[k + 2] < 0 ? -1 : 1, gx = (down(x + e, y) - down(x - e, y)) / (2 * e), gy = (down(x, y + e) - down(x, y - e)) / (2 * e), nz = Math.max(0.2, Math.abs(N[k + 2])), nx = (up * N[k]) / nz + gx, ny = (up * N[k + 1]) / nz + gy, l = Math.hypot(nx, ny, 1);
        N[k] = (up * nx) / l; N[k + 1] = (up * ny) / l; N[k + 2] = up / l;
      }
      meshes[i] = { ...f, positions: P, normals: N, ...(film ? { indices: whole(P, f.indices) } : {}) };
      if (film && !materials[m.material].film!.under) strip.push(i);
    }
    // the side of the opening, as thick as the strip; and under the strip no fibre of the paper stands up through it
    const side = meshes.find((m) => m.layerId === id && !materials[m.material].film && !hair(m)), cover = yield* tops(strip.map((i) => meshes[i]), g);
    if (side) for (const i of strip) {
      const wall = lip(meshes[i], (x, y) => near(x, y) < 0.4, 0.06);
      if (wall) meshes.push({ ...wall, material: side.material, layerId: id });
    }
    for (const [i, m] of meshes.entries()) {
      if (!hair(m) || !m.layerId || (order.get(m.layerId) ?? 1e9) >= mine) continue;
      const P = m.positions, kept: number[] = [];
      for (let k = 0; k < m.indices.length; k += 3) {
        const a = 3 * m.indices[k], p = Math.floor((P[a] - g.x0) / CELL), q = Math.floor((P[a + 1] - g.y0) / CELL);
        if (p < 0 || q < 0 || p >= g.w || q >= g.h || cover[q * g.w + p] === NONE) kept.push(m.indices[k], m.indices[k + 1], m.indices[k + 2]);
      }
      if (kept.length < m.indices.length) meshes[i] = { ...m, indices: Uint32Array.from(kept) };
    }
  }
}

/** A side along every open edge of a sheet where `is` says so, `mm` high. */
function lip(m: RtMesh, is: (x: number, y: number) => boolean, mm: number): RtMesh | null {
  const { positions: P, indices: I } = m, sides = new Map<number, [number, number, number]>(), key = (a: number, b: number): number => Math.min(a, b) * 67108864 + Math.max(a, b);
  for (let i = 0; i < I.length; i += 3) for (let e = 0; e < 3; e++) { const a = I[i + e], b = I[i + ((e + 1) % 3)], k = key(a, b), had = sides.get(k); if (had) had[2]++; else sides.set(k, [a, b, 1]); }
  const p: number[] = [], n: number[] = [], t: number[] = [];
  for (const [a, b, count] of sides.values()) {
    if (count !== 1 || !is(P[3 * a], P[3 * a + 1]) || !is(P[3 * b], P[3 * b + 1])) continue;
    const dx = P[3 * b] - P[3 * a], dy = P[3 * b + 1] - P[3 * a + 1], l = Math.hypot(dx, dy);
    if (l < 1e-7) continue;
    const at = p.length / 3;
    for (const v of [a, b]) for (const z of [0, mm]) { p.push(P[3 * v], P[3 * v + 1], Math.max(0.005, P[3 * v + 2] - z)); n.push(dy / l, -dx / l, 0); }
    // (which way round is out: away from the third corner is known by how the sheet turns; both faces are drawn)
    t.push(at, at + 1, at + 2, at + 2, at + 1, at + 3);
  }
  return t.length ? { positions: new Float32Array(p), normals: new Float32Array(n), indices: Uint32Array.from(t), material: 0, part: 'side' } : null;
}
