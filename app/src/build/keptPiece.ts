/**
 * Puts what a piece went through on the desk (layer.fromDesk, model/fromDesk.ts) on its built pieces: only the kept part
 * remains, with the pale torn paper along its torn edge, and a crumpled one keeps its creases. Loaded only for such a layer.
 */
import { sdfFromCoverage } from '../geometry/edt';
import { marchingSquares } from '../geometry/contour';
import { rdp } from '../geometry/polygon';
import { rasterizeCoverage } from '../geometry/raster';
import { fibreSkipMm, fibreSkips, showsOwnColour, tornRun } from '../cut/tornLine';
import { ladderToResearch } from '../model/skill';
import { fbm2D } from '../geometry/noise';
import { hashSeed, mulberry32 } from '../util/random';
import { creaseNetwork, firstDensity, FLATTENED, type CreaseNetwork } from '../fx/crumple';
import { paperFx } from '../fx/paperFx';
import { crumpleInto } from './crumpledPiece';
import type { FromDesk } from '../model/fromDesk';
import type { Vec2 } from '../model/types';
import { stampCrease, TORN_LINE_BIAS } from './rasterize';
import type { BuiltPiece } from './types';

export interface KeptOpts {
  map: FromDesk;
  buildScale: number;
  /** Build px per mm. */
  pxPerMm: number;
  /** Changes with the map (texture cache key). */
  tag: string;
}

/** The kept outline was simplified when the desk stored it: an edge that is not torn gets this much back, mm. */
const SPARE_MM = 0.3;
/** How far into the paper the second line of a torn run is worked out, mm (wider than the widest band). */
const REACH_MM = 4.5;

/** One sample of a torn run: where (layer build px), how far the edge strays there and how far behind it the print ends, mm. */
export interface Torn {
  x: number;
  y: number;
  out: number;
  gap: number;
}

/**
 * The torn runs: fibre skips and tongues on the outline, and behind it the band where the printed skin ends, by the rule
 * of the tear cut (cut/tornLine.ts tornRun) for the piece's own paper and level.
 */
function tornSamples(o: KeptOpts, p: BuiltPiece): Torn[] {
  // (what stayed on the card tore all round: desk/mend.ts)
  const runsOf = [...(o.map.torn ?? []), ...(o.map.gone ?? []).map((r) => [...r, r[0], r[1]])];
  const out: Torn[] = [];
  const paper = p.paper;
  const dyed = showsOwnColour(p.look.paper.printMode, paper.defaultPrint);
  const r = ladderToResearch(p.look.cut.skill);
  const k = o.buildScale / o.pxPerMm;
  runsOf.forEach((run, ri) => {
    const pts = Array.from({ length: run.length / 2 }, (_, i): Vec2 => [run[2 * i] * k, run[2 * i + 1] * k]);
    const along = tornRun(pts, { paper: { id: paper.id, tearCoreMm: paper.tearCoreMm, tearFibreMm: paper.tearFiberMm }, r, dyed, out: 1, grain: p.grainAngle });
    const seed = hashSeed('kept', ri, Math.round(run[0]), Math.round(run[1]));
    const skips = fibreSkips(hashSeed(seed, 'skips'), along.length, 0.1, fibreSkipMm(paper.tearFiberMm), true);
    along.forEach((s, i) => out.push({ x: s.x * o.pxPerMm, y: s.y * o.pxPerMm, out: skips[i] + s.tongue + 0.12 * fbm2D(s.x, s.y, seed, 0.7, 2), gap: s.gap }));
  });
  return out;
}

/**
 * How far behind the torn edge the print ends at this sample, mm: the width of the pale rim along the edge. One function of the
 * sample, so that widths measured on real tears (a rim that widens, thins out to nothing in places) can go in here.
 */
export function rimWidthMm(s: Torn): number {
  return s.gap;
}

/** For each pixel near a torn run: the distance to it (mm) and which sample is nearest. */
function nearTorn(samples: readonly Torn[], o: KeptOpts, p: BuiltPiece): { d: Float32Array; at: Int32Array } | null {
  if (!samples.length) return null;
  const w = p.width, h = p.height, d = new Float32Array(w * h).fill(99), at = new Int32Array(w * h);
  const reach = REACH_MM * o.pxPerMm;
  samples.forEach((s, n) => {
    const x = s.x - p.x, y = s.y - p.y;
    for (let j = Math.max(0, Math.floor(y - reach)); j <= Math.min(h - 1, Math.ceil(y + reach)); j++)
      for (let i = Math.max(0, Math.floor(x - reach)); i <= Math.min(w - 1, Math.ceil(x + reach)); i++) {
        const v = Math.hypot(i + 0.5 - x, j + 0.5 - y) / o.pxPerMm, k = j * w + i;
        if (v < d[k]) (d[k] = v), (at[k] = n);
      }
  });
  return { d, at };
}

/**
 * The creases of a ball flattened out again, in mm about the middle of a wMm x hMm box: the crumple's own network
 * (fx/crumple.ts), split as far as the facet gate judges flattened paper (FLATTENED), so thin paper has many small facets
 * and card a few large ones.
 */
export function flattenedCreases(seed: number, paper: string, wMm: number, hMm: number, grainAngle = 0): CreaseNetwork {
  const id = paperFx(paper as Parameters<typeof paperFx>[0]);
  return creaseNetwork({ wMm, hMm, density: firstDensity(id.id) * FLATTENED, grainAngle, grain: id.grain, seed, maxFacets: 4000 });
}

/** The box the creases of these pieces are laid out in (all of the layer, so they run on from one piece to the next), mm. */
function creaseBox(pieces: readonly BuiltPiece[], pxPerMm: number): { x: number; y: number; w: number; h: number } {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pieces) (x0 = Math.min(x0, p.x)), (y0 = Math.min(y0, p.y)), (x1 = Math.max(x1, p.x + p.width)), (y1 = Math.max(y1, p.y + p.height));
  return { x: x0 / pxPerMm, y: y0 / pxPerMm, w: (x1 - x0) / pxPerMm, h: (y1 - y0) / pxPerMm };
}

/** The crease segments of one piece, in its texture px, with their strength: some fade out before they reach another. */
/** One crease of a piece, in its texture px: how strong, whether it stands up (a ridge) or down, and how it fades out. */
export interface PieceCrease {
  a: Vec2;
  b: Vec2;
  strength: number;
  up: boolean;
  /** 0: as strong all along; otherwise it peters out towards b (> 0) or a (< 0) over this share of its length. */
  fade: number;
}
/** Its strength at t (0 at a, 1 at b). */
export const creaseAt = (c: PieceCrease, t: number): number => (c.fade ? c.strength * Math.min(1, Math.max(0, (1 - (c.fade < 0 ? 1 - t : t)) / Math.abs(c.fade))) : c.strength);

/** The creases of one piece: some strong, some faint, and a third of them peter out before they meet another. */
export function pieceCreases(net: CreaseNetwork, seed: number, box: { x: number; y: number; w: number; h: number }, p: BuiltPiece, pxPerMm: number): PieceCrease[] {
  const stiff = p.paper.stiffness ?? 0.5;
  const px = (q: readonly number[]): Vec2 => [(q[0] + box.x + box.w / 2) * pxPerMm - p.x, (q[1] + box.y + box.h / 2) * pxPerMm - p.y];
  return net.creases.map((c, i) => {
    const r = mulberry32(hashSeed(seed, 'crease', i));
    // (card: mostly strong ones; tissue: many faint ones)
    const strength = Math.min(1, (0.25 + 0.75 * Math.pow(r(), 1.6 - stiff)) * (0.75 + 0.4 * stiff));
    const fade = r() < 0.33 ? (r() < 0.5 ? -1 : 1) * (0.25 + 0.5 * r()) : 0;
    return { a: px(c.a), b: px(c.b), strength, up: r() < 0.5, fade };
  });
}

/** The same creases cut into pieces of about 0.6 mm, each with its own strength, for the groove (B). */
export function creaseSegments(creases: readonly PieceCrease[], pxPerMm: number): { a: Vec2; b: Vec2; strength: number }[] {
  const out: { a: Vec2; b: Vec2; strength: number }[] = [];
  for (const c of creases) {
    const n = Math.max(1, Math.ceil(Math.hypot(c.b[0] - c.a[0], c.b[1] - c.a[1]) / (0.6 * pxPerMm)));
    for (let k = 0; k < n; k++) {
      const s = creaseAt(c, (k + 0.5) / n);
      if (s < 0.04) continue;
      const at = (t: number): Vec2 => [c.a[0] + (c.b[0] - c.a[0]) * t, c.a[1] + (c.b[1] - c.a[1]) * t];
      out.push({ a: at(k / n), b: at((k + 1) / n), strength: s });
    }
  }
  return out;
}

/**
 * A crumpled piece flattened out: flat facets, each leaning its own way (baked into the colour, as the light would find
 * it), with sharp creases of different strength between them (B, the groove the renderers draw), and on stiff paper the
 * print cracked open along the strong ones: a pale, broken line.
 */
function crease(p: BuiltPiece, o: KeptOpts, seed: number, net: CreaseNetwork, box: { x: number; y: number; w: number; h: number }, albedo: Uint8ClampedArray, fields: Float32Array): PieceCrease[] {
  const w = p.width, h = p.height, k = o.pxPerMm;
  const stiff = p.paper.stiffness ?? 0.5;
  // one lean per facet, no pattern: most lean a little, some a lot; card stays more open than thin paper
  const amp = 0.025 + 0.02 * stiff;
  const facet = new Int32Array(w * h).fill(-1);
  net.facets.forEach((f, fi) => {
    const ring = f.ring.map((i) => net.points[i]).map((q): Vec2 => [(q[0] + box.x + box.w / 2) * k - p.x, (q[1] + box.y + box.h / 2) * k - p.y]);
    let y0 = Infinity, y1 = -Infinity;
    for (const q of ring) (y0 = Math.min(y0, q[1])), (y1 = Math.max(y1, q[1]));
    for (let j = Math.max(0, Math.floor(y0)); j <= Math.min(h - 1, Math.ceil(y1)); j++) {
      const yc = j + 0.5, xs: number[] = [];
      for (let i = 0, l = ring.length - 1; i < ring.length; l = i++) {
        const [ax, ay] = ring[l], [bx, by] = ring[i];
        if (ay > yc !== by > yc) xs.push(ax + ((yc - ay) / (by - ay)) * (bx - ax));
      }
      xs.sort((a, b) => a - b);
      for (let q = 0; q + 1 < xs.length; q += 2)
        for (let i = Math.max(0, Math.ceil(xs[q] - 0.5)); i <= Math.min(w - 1, Math.floor(xs[q + 1] - 0.5)); i++) facet[j * w + i] = fi;
    }
  });
  const lean = net.facets.map((_, fi) => {
    const r = mulberry32(hashSeed(seed, 'lean', fi));
    const v = 2 * r() - 1;
    return 1 + amp * Math.sign(v) * Math.pow(Math.abs(v), 1.4);
  });
  // (the tone of each facet, softened over a pixel each way so a slanting crease is not a staircase. No lift per facet:
  // the facets of a flattened sheet meet at the creases, and a step in the lift is a cliff drawn texel by texel)
  const tone = new Float32Array(w * h).fill(1);
  for (let q = 0; q < w * h; q++) if (facet[q] >= 0) tone[q] = lean[facet[q]];
  for (let q = 0; q < w * h; q++) {
    if (facet[q] < 0 || fields[4 * q] <= 0) continue;
    const x = q % w, y = (q - x) / w;
    let m = 0, n = 0;
    for (let j = Math.max(0, y - 1); j <= Math.min(h - 1, y + 1); j++)
      for (let i = Math.max(0, x - 1); i <= Math.min(w - 1, x + 1); i++) (m += tone[j * w + i]), n++;
    for (let c = 0; c < 3; c++) albedo[4 * q + c] = albedo[4 * q + c] * (m / n);
  }
  const creases = pieceCreases(net, seed, box, p, k);
  const width = Math.min(0.8, Math.max(0.3, 0.3 + (p.paper.thicknessMm ?? 0.1) * 1.2)) * k;
  for (const s of creaseSegments(creases, k)) stampCrease(s.a, s.b, s.strength, width, fields, w, h, 0, 0);
  // the fold itself: the flank that faces the lamp (upper left) is lit, the other in shade, a ridge one way round and a
  // furrow the other; on stiff paper the print cracks along a strong crease and the core shows in broken stretches
  const pale = Math.min(1, Math.max(0, (stiff - 0.45) / 0.35));
  const flank = (0.25 + 0.2 * stiff) * k, core = 0.06 * k, L = Math.SQRT1_2;
  creases.forEach((c, i) => {
    const dx = c.b[0] - c.a[0], dy = c.b[1] - c.a[1], l = Math.hypot(dx, dy) || 1, l2 = l * l;
    const nx = -dy / l, ny = dx / l;
    // (how squarely each flank faces the lamp; up or down decides which flank)
    const facing = (nx * -L + ny * -L) * (c.up ? 1 : -1) * (0.16 + 0.06 * stiff);
    // cracked stretches of 2 to 6 mm, open or closed
    const rs = mulberry32(hashSeed(seed, 'pale', i))();
    const len = 2 + 4 * rs;
    const open = (t: number) => pale > 0 && mulberry32(hashSeed(seed, 'pale', i, Math.floor((t * l) / k / len + rs)))() < 0.5;
    const reach = 2 * flank;
    for (let j = Math.max(0, Math.floor(Math.min(c.a[1], c.b[1]) - reach)); j <= Math.min(h - 1, Math.ceil(Math.max(c.a[1], c.b[1]) + reach)); j++)
      for (let x = Math.max(0, Math.floor(Math.min(c.a[0], c.b[0]) - reach)); x <= Math.min(w - 1, Math.ceil(Math.max(c.a[0], c.b[0]) + reach)); x++) {
        const q = j * w + x;
        if (fields[4 * q] <= 0) continue;
        const px = x + 0.5 - c.a[0], py = j + 0.5 - c.a[1];
        const t = (px * dx + py * dy) / l2;
        if (t < 0 || t > 1) continue;
        const d = px * nx + py * ny, ad = Math.abs(d);
        if (ad >= reach) continue;
        const st = creaseAt(c, t);
        if (st < 0.02) continue;
        const m = 1 + Math.tanh(d / 0.7) * facing * st * Math.exp(-((ad / flank) ** 2)); // (lit to shaded across the fold within a pixel, not a jump drawn texel by texel)
        for (let ch = 0; ch < 3; ch++) albedo[4 * q + ch] = albedo[4 * q + ch] * m;
        if (ad < core && st > 0.5 && open(t)) {
          const v = 0.55 * pale * st * (1 - ad / core);
          for (let ch = 0; ch < 3; ch++) albedo[4 * q + ch] += (245 - albedo[4 * q + ch]) * v;
        }
      }
  });
  return creases;
}

/**
 * The creases as folds for the Ray traced paper (BuiltPiece.creases, texture px): each crease whole, a petering one up to
 * where half of it is left, clipped to the piece's texture.
 */
export function creaseFolds(creases: readonly PieceCrease[], w: number, h: number): { a: Vec2; b: Vec2; strength: number }[] {
  const out: { a: Vec2; b: Vec2; strength: number }[] = [];
  for (const c of creases) {
    const dx = c.b[0] - c.a[0], dy = c.b[1] - c.a[1];
    let t0 = c.fade < 0 ? -c.fade / 2 : 0, t1 = c.fade > 0 ? 1 - c.fade / 2 : 1;
    // (Liang-Barsky against 0..w, 0..h)
    for (const [q, r] of [[-dx, c.a[0]], [dx, w - c.a[0]], [-dy, c.a[1]], [dy, h - c.a[1]]] as const) {
      if (q === 0) { if (r < 0) t1 = -1; continue; }
      const t = r / q;
      if (q < 0) t0 = Math.max(t0, t);
      else t1 = Math.min(t1, t);
    }
    if (t1 > t0) out.push({ a: [c.a[0] + dx * t0, c.a[1] + dy * t0], b: [c.a[0] + dx * t1, c.a[1] + dy * t1], strength: c.strength });
  }
  return out;
}

/**
 * The one crease of a careful pull (FromDesk.crease): not a ruled line, one flank a little lit and the other a little in
 * shade, deeper in the middle than at its ends, and no pale core. Returns it as short runs in the piece's texture px.
 */
function softCrease(p: BuiltPiece, o: KeptOpts, c: number[], albedo: Uint8ClampedArray, fields: Float32Array): PieceCrease[] {
  const w = p.width, h = p.height, k = o.pxPerMm;
  const a: Vec2 = [c[0] * o.buildScale - p.x, c[1] * o.buildScale - p.y], b: Vec2 = [c[2] * o.buildScale - p.x, c[3] * o.buildScale - p.y];
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
  if (l < k) return [];
  const seed = hashSeed('crease', Math.round(c[0]), Math.round(c[1]));
  const nx = -dy / l, ny = dx / l, mm = l / k;
  const bend = (t: number): number => (1.3 * fbm2D(t * mm, 0.5, seed, 22, 2) + 0.3 * fbm2D(t * mm, 7.5, seed, 3.5, 2)) * k * Math.min(1, 5 * Math.min(t, 1 - t) + 0.3);
  const power = (t: number): number => c[4] * Math.max(0, Math.min(1.25, 0.55 + 0.6 * Math.sin(Math.PI * t) + 0.9 * fbm2D(t * mm, 3.5, seed, 9, 2)));
  const facing = (nx + ny) * -Math.SQRT1_2 < 0 ? -1 : 1; // (which flank the lamp, upper left, finds)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const q = y * w + x;
      if (fields[4 * q] <= 0) continue;
      const t = ((x + 0.5 - a[0]) * dx + (y + 0.5 - a[1]) * dy) / (l * l);
      if (t < 0 || t > 1) continue;
      const d = ((x + 0.5 - a[0]) * nx + (y + 0.5 - a[1]) * ny - bend(t)) / k;
      if (Math.abs(d) > 5) continue;
      const side = Math.tanh(d / 0.3) * facing;
      const m = 1 + side * power(t) * (side > 0 ? 0.07 * Math.exp(-((d / 1.1) ** 2)) : 0.1 * Math.exp(-((d / 1.8) ** 2)));
      for (let ch = 0; ch < 3; ch++) albedo[4 * q + ch] = albedo[4 * q + ch] * m;
    }
  const steps = Math.max(2, Math.ceil(mm / 1.5));
  const pts = Array.from({ length: steps + 1 }, (_, i): Vec2 => {
    const t = i / steps, m = bend(t);
    return [a[0] + dx * t + nx * m, a[1] + dy * t + ny * m];
  });
  const out: PieceCrease[] = [];
  for (let i = 0; i < steps; i++) {
    const s = power((i + 0.5) / steps);
    out.push({ a: pts[i], b: pts[i + 1], strength: Math.min(1, 0.5 * s), up: facing > 0, fade: 0 });
    stampCrease(pts[i], pts[i + 1], 0.45 * s, 0.7 * k, fields, w, h, 0, 0);
  }
  return out;
}

export function keptPieces(pieces: BuiltPiece[], o: KeptOpts): BuiltPiece[] {
  const out: BuiltPiece[] = [];
  const creased = o.map.creased;
  const box = creased !== undefined ? creaseBox(pieces, o.pxPerMm) : null;
  let net: CreaseNetwork | null = null;
  const ringsOf = (runs: number[][] | undefined) => runs?.map((r) => Array.from({ length: r.length / 2 }, (_, i): Vec2 => [r[2 * i] * o.buildScale, r[2 * i + 1] * o.buildScale]));
  const keep = ringsOf(o.map.keep), gone = ringsOf(o.map.gone), skin = ringsOf(o.map.skin);
  for (const p of pieces) {
    const w = p.width, h = p.height, n = w * h;
    const albedo = new Uint8ClampedArray(p.albedo.data);
    const fields = new Float32Array(p.fields);
    const glue = p.glue ? new Uint8ClampedArray(p.glue) : null;
    let rings = p.rings;
    if ((keep || gone) && !p.ink) {
      const field = (rings: Vec2[][]) => sdfFromCoverage(rasterizeCoverage(rings.map((r) => r.map(([x, y]): Vec2 => [x - p.x, y - p.y])), w, h), w, h, 1);
      const sdf = keep ? field(keep) : new Float32Array(n).fill(1e6); // (+ inside the kept part)
      // (one by one: two that lie over each other must not cancel out, as even-odd rings would)
      for (const ring of gone ?? []) {
        const g = field([ring]);
        for (let i = 0; i < n; i++) sdf[i] = Math.min(sdf[i], -g[i]);
      }
      const samples = tornSamples(o, p);
      const torn = nearTorn(samples, o, p);
      // (the outline as the cut drew it, without its slits: traced from the field, a slit is a notch that glue and shadow run out of)
      const drawn = sdfFromCoverage(rasterizeCoverage(p.rings.map((r) => r.map(([x, y]): Vec2 => [x - p.x, y - p.y])), w, h), w, h, 1);
      const outline = new Float32Array(n);
      let left = 0;
      for (let k = 0; k < n; k++) {
        const q = 4 * k, t = torn ? torn.d[k] : 99;
        const near = t < 99 ? samples[torn!.at[k]] : null;
        const tornIn = Math.max(-p.pad, sdf[k] + (near && t < 1.6 ? near.out : SPARE_MM) * o.pxPerMm);
        // (only where the tear is the nearer edge: a side the scissors cut stays sharp, however close the tear runs by it)
        const by = near && tornIn <= fields[q] ? near : null;
        const inside = by ? tornIn : Math.max(-p.pad, sdf[k] + SPARE_MM * o.pxPerMm);
        outline[k] = p.rings.length ? Math.min(drawn[k], inside) : fields[q];
        if (inside < fields[q]) {
          // cut here: no flap, no crease from the part that went
          fields[q] = inside;
          if (inside < -1 && !by) albedo[q + 3] = 0; // (by a tear the colour stays: loose fibres stand out there)
          if (glue && inside < 0) glue[q] = glue[q + 1] = glue[q + 2] = glue[q + 3] = 0;
        }
        if (fields[q] > 0) left++;
        if (by && fields[q] > -2 * o.pxPerMm) {
          // (in G, below 0, as for any torn piece: build/rasterize.ts stampTornLine)
          const v = Math.min(fields[q] - rimWidthMm(by) * o.pxPerMm, 23);
          fields[q + 1] = Math.max(-p.pad, v) - TORN_LINE_BIAS;
          // (what the blades left there is gone: below 0 now means a tear's own back skin)
          if (p.look.cut.leans && fields[q + 2] < 0) fields[q + 2] = 0;
        }
      }
      // (a letter that did not come: nothing of it is left)
      if (left < 2 * o.pxPerMm * o.pxPerMm) continue;
      rings = marchingSquares(outline, w, h, 0, { minVertices: 6 })
        .map((r) => rdp(r, 0.6).map(([x, y]): Vec2 => [x + p.x, y + p.y]))
        .filter((r) => r.length > 2);
      if (!rings.length) continue;
    }
    // the face that stayed on the card: bare torn paper, drawn as along any tear (below 0 in G, past the printed skin)
    for (const ring of p.ink ? [] : (skin ?? [])) {
      const s = sdfFromCoverage(rasterizeCoverage([ring.map(([x, y]): Vec2 => [x - p.x, y - p.y])], w, h), w, h, 1);
      for (let i = 0; i < n; i++) {
        const q = 4 * i;
        if (fields[q] <= 0 || s[i] < -1.5 * o.pxPerMm) continue;
        // (ragged, not the drawn ring)
        const x = (p.x + (i % w)) / o.pxPerMm, y = (p.y + Math.floor(i / w)) / o.pxPerMm;
        const v = Math.min(23, (0.55 * fbm2D(x, y, 77, 1.1, 3) + 0.2 * fbm2D(x, y, 78, 0.25, 2)) * o.pxPerMm - s[i]);
        const had = fields[q + 1] < -0.5 ? fields[q + 1] + TORN_LINE_BIAS : 99;
        fields[q + 1] = Math.max(-p.pad, Math.min(v, had)) - TORN_LINE_BIAS;
      }
    }
    let creases = p.creases;
    if (o.map.crease && !p.ink) {
      // (the Ray traced paper bends along it a little)
      const folds = creaseFolds(softCrease(p, o, o.map.crease, albedo, fields), w, h);
      if (folds.length) creases = [...(creases ?? []), ...folds];
    }
    if (creased !== undefined && box && !p.ink) {
      // (folds 2: fetched back since 25 Dec 2026; a piece from before keeps the drawing it had)
      const made = o.map.folds === 2 ? crumpleInto(p, o.pxPerMm, creased, box, albedo, fields) : crease(p, o, creased, (net ??= flattenedCreases(creased, p.paper.id, box.w, box.h, p.grainAngle ?? 0)), box, albedo, fields);
      const folds = creaseFolds(made, w, h);
      // (the Ray traced paper bends along them as along the folds of the cut: raytrace/shape/kinks.ts cutKinks)
      if (folds.length) creases = [...(creases ?? []), ...folds];
    }
    out.push({ ...p, albedo: { width: w, height: h, data: albedo }, fields, glue, rings, ...(creases ? { creases } : {}), version: `${p.version}:${o.tag}` });
  }
  return out;
}
