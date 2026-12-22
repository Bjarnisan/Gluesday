/**
 * The two eyes of a face in a picture, for the watercolour painter (build/watercolourPaint.ts): eyes decide whether a painted animal
 * or person looks alive, so they are painted on purpose and not left to whichever area they fall in.
 *
 * An eye is a small dark round spot; two of the same size, side by side, with a face around them that is much the same on both
 * sides when it is mirrored. Works on the painter's plan grid; no randomness. Null = no face, and nothing is painted.
 */
export interface Eye {
  /** cells */
  x: number;
  y: number;
  r: number;
}

/** How clear a face has to be; below it lie beards, leaves and eggs. */
const CLEAR = 0.135;

/** L = lightness, S = 1 on the subject; blur(field, mm) blurs in place and returns the field; q = cells per mm. */
export function findEyes(L: Float32Array, S: Float32Array, w: number, h: number, q: number, rMin: number, rMax: number, blur: (a: Float32Array, mm: number) => Float32Array): [Eye, Eye] | null {
  interface Spot extends Eye {
    c: number;
    l: number;
  }
  const spots: Spot[] = [];
  for (let r = rMin; r <= rMax; r *= 1.3) {
    const core = blur(L.slice(), 0.45 * r), ring = blur(L.slice(), 1.5 * r), R = r * q, d = Math.max(1, Math.round(0.6 * R)), e = Math.max(1, Math.round(0.35 * R));
    const m = Math.ceil(R) + 1;
    for (let y = m; y < h - m; y++) {
      for (let x = m; x < w - m; x++) {
        const i = y * w + x, c = ring[i] - core[i];
        if (c < 0.07 || core[i] > 0.42 || S[i] < 0.6) continue;
        let top = true;
        for (let v = -e; v <= e && top; v++) for (let u = -e; u <= e; u++) {
          const j = i + v * w + u;
          if (ring[j] - core[j] > c || (ring[j] - core[j] === c && j < i)) {
            top = false;
            break;
          }
        }
        if (!top) continue;
        // round, not a stripe: it gets lighter in every direction
        const xx = core[i - d] + core[i + d] - 2 * core[i], yy = core[i - d * w] + core[i + d * w] - 2 * core[i];
        const xy = (core[i + d * w + d] + core[i - d * w - d] - core[i + d * w - d] - core[i - d * w + d]) / 4;
        const tr = (xx + yy) / 2, de = Math.sqrt(((xx - yy) / 2) ** 2 + xy * xy);
        if (tr - de < 0.22 * (tr + de)) continue;
        spots.push({ x, y, r: R, c, l: core[i] });
      }
    }
  }
  // one spot is found at several sizes: the clearest one counts
  spots.sort((a, b) => b.c - a.c || a.y - b.y || a.x - b.x);
  const kept: Spot[] = [];
  for (const s of spots) {
    if (kept.length >= 48) break;
    if (!kept.some((k) => Math.hypot(k.x - s.x, k.y - s.y) < 0.9 * Math.max(k.r, s.r))) kept.push(s);
  }
  const soft = blur(L.slice(), 0.35 * rMin);
  /** How much the face around two spots is the same when it is mirrored over the line between them (-1..1); 0 = not on the subject. */
  const alike = (a: Spot, b: Spot): number => {
    const D = Math.hypot(b.x - a.x, b.y - a.y), ux = (b.x - a.x) / D, uy = (b.y - a.y) / D, mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    let n = 0, sp = 0, sq = 0, spp = 0, sqq = 0, spq = 0, on = 0, all = 0;
    for (let v = -0.55; v <= 1.15; v += 0.07) {
      for (let u = 0.06; u <= 0.95; u += 0.07) {
        const px = Math.round(mx + (u * ux - v * uy) * D), py = Math.round(my + (u * uy + v * ux) * D);
        const qx = Math.round(mx + (-u * ux - v * uy) * D), qy = Math.round(my + (-u * uy + v * ux) * D);
        all += 2;
        const pi = px >= 0 && py >= 0 && px < w && py < h ? py * w + px : -1, qi = qx >= 0 && qy >= 0 && qx < w && qy < h ? qy * w + qx : -1;
        if (pi >= 0 && S[pi] > 0.5) on++;
        if (qi >= 0 && S[qi] > 0.5) on++;
        if (pi < 0 || qi < 0) continue;
        const p = soft[pi], o = soft[qi];
        n++;
        sp += p;
        sq += o;
        spp += p * p;
        sqq += o * o;
        spq += p * o;
      }
    }
    if (on < 0.72 * all || n < 60) return 0;
    return (spq - (sp * sq) / n) / (Math.sqrt(Math.max(0, spp - (sp * sp) / n) * Math.max(0, sqq - (sq * sq) / n)) + 1e-6);
  };
  let best: [Spot, Spot] | null = null, bestScore = CLEAR;
  const pairs: { a: Spot; b: Spot; score: number; mx: number; my: number; D: number }[] = [];
  for (let i = 0; i < kept.length; i++) {
    for (let j = i + 1; j < kept.length; j++) {
      const a = kept[i].x < kept[j].x ? kept[i] : kept[j], b = a === kept[i] ? kept[j] : kept[i];
      const dx = b.x - a.x, dy = b.y - a.y, D = Math.hypot(dx, dy), r = (a.r + b.r) / 2;
      if (Math.abs(dy) > 0.5 * dx || D < 2.6 * r || D > 11 * r) continue;
      const size = Math.min(a.r, b.r) / Math.max(a.r, b.r);
      if (size < 0.55 || Math.min(a.c, b.c) < 0.45 * Math.max(a.c, b.c) || Math.abs(a.l - b.l) > 0.16) continue;
      const ux = dx / D, uy = dy / D, mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      // the bridge of a nose is between them: two spots in one dark patch are one thing
      if (soft[Math.round(my) * w + Math.round(mx)] < Math.max(a.l, b.l) + 0.08) continue;
      const cor = alike(a, b);
      if (cor < 0.35) continue;
      // a face has brows, a nose and a mouth besides its eyes; two dark spots alone are leaves, buttons or windows
      let more = 0;
      for (const k of kept) if (k !== a && k !== b && k.c > 0.6 * Math.min(a.c, b.c) && Math.hypot(k.x - mx + uy * 0.3 * D, k.y - my - ux * 0.3 * D) < 1.1 * D) more++;
      if (more < 3) continue;
      const score = (Math.min(a.c, b.c) * Math.sqrt(size) * cor * (1 - 0.6 * Math.abs(uy)));
      if (score > CLEAR) pairs.push({ a, b, score, mx, my, D });
      if (score > bestScore) {
        bestScore = score;
        best = [a, b];
      }
    }
  }
  if (!best) return null;
  // the corners of a mouth can be as clear as the eyes: of two such pairs in one face the upper one is the eyes
  const low = pairs.find((p) => p.a === best![0] && p.b === best![1])!;
  let up = low;
  for (const p of pairs) if (p.score > 0.65 * bestScore && Math.abs(p.mx - low.mx) < 0.35 * low.D && low.my - p.my > 0.65 * p.D && low.my - p.my < 1.6 * low.D && p.score > (up === low ? 0 : up.score)) up = p;
  best = [up.a, up.b];
  // brow, lid and iris can run together into one large spot: then the eye is the clear dark spot inside it, small against the
  // distance to the other one
  const [a, b] = best;
  if (a.r + b.r < 0.48 * Math.hypot(b.x - a.x, b.y - a.y)) return [{ x: a.x, y: a.y, r: a.r }, { x: b.x, y: b.y, r: b.r }];
  const inside = (e: Spot): Spot[] => spots.filter((s) => s.r > 0.14 * e.r && s.r <= e.r && Math.hypot(s.x - e.x, s.y - e.y) < 1.3 * e.r);
  let pick = best, top = 0;
  for (const p of inside(a)) {
    for (const o of inside(b)) {
      const size = Math.min(p.r, o.r) / Math.max(p.r, o.r);
      if (size < 0.75) continue;
      const D = Math.hypot(o.x - p.x, o.y - p.y);
      const v = (Math.max(0, alike(p, o)) ** 2 * Math.min(p.c, o.c) * size * (1 - Math.abs(o.y - p.y) / D) * Math.max(0, 0.3 - Math.max(p.l, o.l))) / (1 + ((p.r + o.r) / (0.44 * D)) ** 4);
      if (v > top) {
        top = v;
        pick = [p, o];
      }
    }
  }
  return [{ x: pick[0].x, y: pick[0].y, r: 1.3 * pick[0].r }, { x: pick[1].x, y: pick[1].y, r: 1.3 * pick[1].r }];
}
