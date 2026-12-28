/**
 * Where the bright spots of a picture are: what a person would call that (lamps, candles, fairy lights, stars, glints).
 * A spot is a small round or oval bright patch with darker surroundings on nearly every side; a white wall, a shirt, a pale
 * sky or a field of snow is bright but is no spot. Pure and DOM-free: the picture comes in as RGBA bytes, made small
 * (spots/find.ts).
 *
 * The bright patches are those of every brightness level (a lamp's burnt-out middle at a high one, a dim light's at a low
 * one); of the patches round one place, the one that stands out best is kept.
 */
import { isSkin, lin, pickInk } from './colour';

export interface Spot {
  /** Middle and radius in pixels of the picture that was given. */
  x: number;
  y: number;
  r: number;
  /** The glitter colour (model.ts GLITTER_INKS id; never holographic). */
  ink: string;
  /** How much it stands out (larger first). */
  score: number;
  /** A flame or a star: how far it reaches along x and y (standard deviation); absent = round. */
  shape?: [number, number];
  /** A gold thing (its outline is found by colour, not by light). */
  gold?: true;
}

export const MAX_SPOTS = 60;
const LEVELS = [0.97, 0.94, 0.91, 0.87, 0.82, 0.77, 0.71, 0.64, 0.57];
/** The largest spot, as a share of the picture's long side (radius). */
const LARGEST = 0.045;

interface Cand {
  x: number;
  y: number;
  r: number;
  score: number;
  /** The light round it (linear): under 0.09 it is night there. */
  around: number;
  /** Burnt out in the middle, and how far up it goes in each sense (the smallest of several that explain one place wins). */
  hot: boolean;
  /** Extent along x and y (standard deviation, px): a flame or a star is not a round dab. */
  sx: number;
  sy: number;
  /** A flame, a star: glitter goes there first. */
  kind?: 'flame' | 'gold';
  /** How it stands out and what it looks like, for "more of the same". */
  stand: number;
  body: number;
  warm: number;
}

const DIRS = Array.from({ length: 16 }, (_, i) => [Math.cos((i * Math.PI) / 8), Math.sin((i * Math.PI) / 8)] as const);

export function findSpots(rgba: Uint8Array | Uint8ClampedArray, w: number, h: number): Spot[] {
  const n = w * h;
  const long = Math.max(w, h);
  // v: how bright it looks (a coloured light is bright in its own colour); m: how much light that is (linear)
  const v = new Float32Array(n), m = new Float32Array(n);
  const toLin = Float32Array.from({ length: 256 }, (_, i) => lin(i));
  for (let i = 0; i < n; i++) {
    const r = rgba[4 * i], g = rgba[4 * i + 1], b = rgba[4 * i + 2];
    const top = Math.max(r, g, b);
    v[i] = (0.6 * top + 0.4 * (0.21 * r + 0.72 * g + 0.07 * b)) / 255;
    m[i] = 0.5 * toLin[top] + 0.5 * (0.21 * toLin[r] + 0.72 * toLin[g] + 0.07 * toLin[b]);
  }
  // night or day: the middle brightness of the picture
  const sample = Array.from({ length: 2001 }, (_, k) => v[Math.floor((k / 2001) * n)]).sort((p, q) => p - q);
  const night = sample[1000] < 0.4, day = sample[1000] > 0.5;
  const mark = new Int32Array(n);
  const stack = new Int32Array(n);
  const member = new Int32Array(n);
  const most = Math.ceil(Math.PI * (LARGEST * long) ** 2);
  // faint: not sure enough on their own; taken when they look like several sure ones (alike below)
  const cands: Cand[] = [], faint: Cand[] = [];
  let id = 0;
  for (const level of LEVELS) {
    const floor = ++id;
    for (let start = 0; start < n; start++) {
      if (v[start] < level || mark[start] >= floor) continue;
      id++;
      let top = 0, count = 0;
      stack[top++] = start;
      mark[start] = id;
      let sx = 0, sy = 0, xx = 0, yy = 0, xy = 0, light = 0, peak = 0, whitest = 0, bright = 0;
      while (top) {
        const i = stack[--top];
        const x = i % w, y = (i - x) / w;
        if (count < most) member[count] = i;
        count++;
        sx += x, sy += y, xx += x * x, yy += y * y, xy += x * y;
        if (x > 0 && mark[i - 1] < floor && v[i - 1] >= level) mark[i - 1] = id, (stack[top++] = i - 1);
        if (x < w - 1 && mark[i + 1] < floor && v[i + 1] >= level) mark[i + 1] = id, (stack[top++] = i + 1);
        if (y > 0 && mark[i - w] < floor && v[i - w] >= level) mark[i - w] = id, (stack[top++] = i - w);
        if (y < h - 1 && mark[i + w] < floor && v[i + w] >= level) mark[i + w] = id, (stack[top++] = i + w);
      }
      if (count > most || count < 2) continue; // a large bright surface, or a speck of noise
      for (let k = 0; k < count; k++) {
        const i = member[k];
        light += m[i];
        const high = Math.max(rgba[4 * i], rgba[4 * i + 1], rgba[4 * i + 2]) / 255;
        if (high > peak) peak = high;
        const luma = (0.21 * rgba[4 * i] + 0.72 * rgba[4 * i + 1] + 0.07 * rgba[4 * i + 2]) / 255;
        if (luma > bright) bright = luma;
        const low = Math.min(rgba[4 * i], rgba[4 * i + 1], rgba[4 * i + 2]) / 255;
        if (low > whitest) whitest = low;
      }
      light /= count;
      const cx = sx / count, cy = sy / count;
      const a = xx / count - cx * cx + 1 / 12, c = yy / count - cy * cy + 1 / 12, b = xy / count - cx * cy;
      const half = Math.sqrt(((a - c) / 2) ** 2 + b * b);
      const l1 = (a + c) / 2 + half, l2 = Math.max(1 / 12, (a + c) / 2 - half);
      // a candle flame: a small upright tongue, burnt out, warm
      const flame = level >= 0.91 && count >= 6 && c > 2.2 * a && Math.sqrt(a) < long * 0.008 && count < Math.PI * (long * 0.016) ** 2 && peak > 0.985 && bright > 0.9;
      if (count > 8 && l1 > l2 * (flame ? 14 : 8)) continue; // a line: an edge, a wire, a frame
      // how much of the oval with the same spread it fills: a clump of snow or a flower is ragged
      const fill = count / (4 * Math.PI * Math.sqrt(l1 * l2));
      if (count > 30 && fill < 0.62 && !flame) continue;
      const r = Math.sqrt(count / Math.PI);
      const far = Math.max(r * 1.9 + 2, Math.sqrt(l1) * 2 + 3);
      const ring: number[] = [], ringLight: number[] = [];
      for (const [dx, dy] of DIRS) {
        const x = Math.round(cx + dx * far), y = Math.round(cy + dy * far);
        if (x < 1 || y < 1 || x >= w - 1 || y >= h - 1) continue;
        const i = y * w + x;
        ring.push((v[i] + v[i - 1] + v[i + 1] + v[i - w] + v[i + w]) / 5);
        ringLight.push((m[i] + m[i - 1] + m[i + 1] + m[i - w] + m[i + w]) / 5);
      }
      if (ring.length < 9) continue;
      ring.sort((p, q) => p - q);
      ringLight.sort((p, q) => p - q);
      let mean = 0;
      for (const q of ring) mean += q;
      mean /= ring.length;
      let body = 0;
      for (let k = 0; k < count; k++) body += v[member[k]];
      body /= count;
      // some sides may be bright too (the next light on a string, the wire)
      const stand = body - ring[Math.floor(ring.length * 0.72)];
      const around = ringLight[Math.floor(ringLight.length * 0.5)];
      // warm: round it and in it, red is above blue
      let warm = 0;
      for (let k = 0; k < count; k++) warm += rgba[4 * member[k]] - rgba[4 * member[k] + 2];
      warm /= count * 255;
      if (flame && warm > 0.04) {
        if (body - mean >= 0.06 && stand >= 0.04 && light >= 1.12 * around + 0.02) {
          cands.push({ x: cx, y: cy, r, score: 1 + stand, around, hot: true, sx: Math.sqrt(a), sy: Math.sqrt(c), kind: 'flame', stand, body, warm });
        }
        continue;
      }
      // a tiny sharp point needs less round it (a star, a crystal in snow); and nearly every side must be a little darker.
      // So does a white glint on something coloured (a bauble).
      const tiny = r < long * 0.0045;
      const glint = whitest > 0.96 && r < long * 0.013;
      const here = { x: cx, y: cy, r, around, sx: Math.sqrt(a), sy: Math.sqrt(c), stand, body, warm };
      const unsure = () => {
        // (a light of the same kind that is a bit dimmer, or whose neighbour brightens its surroundings)
        if (!day && r < long * 0.012 && stand >= 0.05 && body - mean >= 0.09 && light >= 1.2 * around + 0.025) faint.push({ ...here, score: stand, hot: false });
      };
      if (stand < (tiny || glint ? 0.07 : 0.11) || body - mean < (tiny || glint ? 0.1 : 0.2) || body - ring[Math.floor(ring.length * 0.86)] < 0.05 || light < (tiny ? 1.5 : glint ? 1.3 : 2.1) * around + 0.05) {
        unsure();
        continue;
      }
      // a light or a glint is burnt out or close to it; snow, a white blossom or pale paint is seldom quite
      const hot = peak > 0.965 && bright > 0.85;
      // a colour that is not near white reads as a light only in the dark; in daylight it is a red flower, a yellow wall
      if (!hot) {
        // ...or a lamp of one strong colour in the dark: it has a glow, and a little further out it is dark (a red flower is not)
        const wide: number[] = [];
        for (const [dx, dy] of DIRS) {
          const x = Math.round(cx + dx * far * 2.4), y = Math.round(cy + dy * far * 2.4);
          if (x >= 0 && y >= 0 && x < w && y < h) wide.push(m[y * w + x]);
        }
        wide.sort((p, q) => p - q);
        if (!(night && peak > 0.78 && whitest < 0.7 && around < 0.45 * light && (wide[wide.length >> 1] ?? 1) < 0.09 && (peak > 0.92 || halo(v, w, h, here)))) {
          unsure();
          continue;
        }
      }
      // something large is a light only when it is burnt out, or in a dark picture
      if (r > long * 0.012 && !(whitest > 0.965 && around < 0.35) && !(bright > 0.96 && around < 0.12) && !(around < 0.03)) continue;
      // by day only what is burnt out and clearly stands out: a white mitten, a blossom or a patch of snow is no light
      if (day && !glint && (stand < 0.2 || body - mean < 0.28)) continue;
      const score = stand * (0.3 + light) * (1 - around) * Math.pow(Math.min(r, long * 0.02), 0.6) * (hot ? 1.3 : 1);
      cands.push({ ...here, score, hot });
    }
  }
  goldShapes(rgba, w, h, mark, stack, member, cands, id);
  cands.sort((a, b) => b.score - a.score);
  const spots: Spot[] = [];
  const sure: { c: Cand; ink: string }[] = [];
  for (const first of cands) {
    if (spots.some((q) => Math.hypot(q.x - first.x, q.y - first.y) < (q.r + first.r) * 1.25 + 3)) continue;
    // the smallest thing that explains the place: the glint, not the whole shaded side of a bauble
    let p = first;
    if (!first.kind) {
      for (const q of cands) {
        if (q.hot && !q.kind && q.r < p.r * 0.6 && q.score > first.score * 0.3 && Math.hypot(q.x - p.x, q.y - p.y) < first.r * 0.95) p = q;
      }
    }
    const colour = pickInk(rgba, w, h, p.x, p.y, p.r);
    // skin is never a spot, and a small glint in skin (an eye, a tooth, a wet lip) is left alone
    // (where it is dark round a spot it is a light, although what a warm light falls on has the colour of skin)
    // (a burnt-out light with its glow round it is a lamp whatever colour its glow falls on; a glint in an eye has none)
    const lamp = p.hot && p.stand >= 0.35 && halo(v, w, h, p);
    if (!p.kind && !lamp && (colour.skinCore > 0.5 || (p.r < long * 0.009 && (colour.skin > (p.around < 0.09 ? 0.5 : 0.3) || colour.skinWide > (p.around < 0.09 ? 0.45 : 0.3))))) continue;
    // (a tiny red mark without a glow is a ribbon or a wrapping, not a light)
    if (!p.kind && !p.hot && colour.ink === 'red' && p.r < long * 0.002) continue;
    // (a nose, a cheek or lit hair can stand up like a flame)
    if (p.kind === 'flame' && (colour.skinCore > 0.5 || colour.skin > 0.55 && colour.skinWide > 0.55)) continue;
    // a large or long pale thing without a glow is cloth or paper (a collar, a cuff), not a light
    if (!p.kind && colour.chroma < 0.09 && p.r > long * 0.0048 && Math.max(p.sx, p.sy) > 1.35 * Math.min(p.sx, p.sy) && !halo(v, w, h, p)) continue;
    // hair shine is not light: a small spot in warm brown, half-lit surroundings must stand out much more
    if (!p.kind && p.r < long * 0.009 && p.stand < 0.35 && (colour.ink === 'gold' || colour.ink === 'copper') && brownRound(rgba, w, h, p) && skinNear(rgba, w, h, p, long * 0.08)) continue;
    sure.push({ c: p, ink: p.kind === 'gold' ? 'gold' : colour.ink });
    spots.push({ x: p.x, y: p.y, r: p.r, ink: p.kind === 'gold' ? 'gold' : colour.ink, score: p.score * (p.kind ? 1 : 1 + colour.chroma), shape: p.kind ? [p.sx, p.sy] : undefined, ...(p.kind === 'gold' ? { gold: true as const } : {}) });
    if (spots.length >= MAX_SPOTS * 2) break;
  }
  // (in an evening or night picture: by day a light has no string of fainter ones round it)
  if (sample[1000] < 0.45) moreOfTheSame(spots, sure, faint, (p) => pickInk(rgba, w, h, p.x, p.y, p.r), long);
  return spread(spots, long).slice(0, MAX_SPOTS);
}

/** The ring round a place is warm brown, as hair is. */
function brownRound(rgba: Uint8Array | Uint8ClampedArray, w: number, h: number, p: Cand): boolean {
  let r = 0, g = 0, b = 0;
  for (const [dx, dy] of DIRS) {
    const x = Math.max(0, Math.min(w - 1, Math.round(p.x + dx * (p.r * 2.5 + 3))));
    const y = Math.max(0, Math.min(h - 1, Math.round(p.y + dy * (p.r * 2.5 + 3))));
    const i = 4 * (y * w + x);
    r += rgba[i] / 16, g += rgba[i + 1] / 16, b += rgba[i + 2] / 16;
  }
  return r > 1.18 * g && g > 1.15 * b && r < 190;
}

/** Skin a little further off: what lies beside a face. */
function skinNear(rgba: Uint8Array | Uint8ClampedArray, w: number, h: number, p: Cand, reach: number): boolean {
  let seen = 0, skin = 0;
  for (let far = reach * 0.4; far <= reach; far += reach * 0.2)
    for (const [dx, dy] of DIRS) {
      const x = Math.round(p.x + dx * far), y = Math.round(p.y + dy * far);
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const i = 4 * (y * w + x);
      seen++;
      if (isSkin(rgba[i], rgba[i + 1], rgba[i + 2])) skin++;
    }
  return seen > 0 && skin / seen > 0.12;
}

/** Two lights of one kind: about the same size, in surroundings about as dark, as warm, and standing out in a like way. */
function alike(a: Cand, b: Cand): boolean {
  return a.r < b.r * 1.7 && b.r < a.r * 1.7 && Math.abs(a.around - b.around) < 0.09 && Math.abs(a.warm - b.warm) < 0.13 && Math.abs(a.body - b.body) < 0.2;
}

/**
 * "The same type": where three or more sure spots are alike and of one glitter, a fainter one that looks like them is one of
 * them too (the dim lights of a string, the far side of a tree). It needs half their standing out and the same glitter.
 */
function moreOfTheSame(spots: Spot[], sure: { c: Cand; ink: string }[], faint: Cand[], colourOf: (p: Cand) => { ink: string; skin: number; skinCore: number }, long: number): void {
  // only burnt-out lights make a family: coloured marks on a wall or a flower do not breed
  const lamps = sure.filter((s) => !s.c.kind && s.c.hot);
  const family = lamps.filter((s) => lamps.filter((t) => t !== s && t.ink === s.ink && alike(s.c, t.c)).length >= 2);
  if (!family.length) return;
  const shown = new Map(spots.map((s) => [s, s.score] as const));
  const usual = [...shown.values()].sort((a, b) => b - a)[Math.min(2, shown.size - 1)];
  faint.sort((a, b) => b.stand - a.stand);
  for (const f of faint) {
    if (spots.length >= MAX_SPOTS * 2) break;
    const like = family.filter((s) => alike(f, s.c) && f.stand >= 0.45 * s.c.stand);
    if (!like.length || spots.some((q) => Math.hypot(q.x - f.x, q.y - f.y) < (q.r + f.r) * 1.25 + 3)) continue;
    // among its own kind, not alone far off
    if (like.filter((s) => Math.hypot(s.c.x - f.x, s.c.y - f.y) < long * 0.18).length < 2) continue;
    const colour = colourOf(f);
    if (colour.skinCore > 0.4 || colour.skin > 0.45 || !like.some((s) => s.ink === colour.ink)) continue;
    spots.push({ x: f.x, y: f.y, r: f.r, ink: colour.ink, score: usual * 0.25 });
  }
}

/** A light has a glow: just outside it is brighter than further out. */
function halo(v: Float32Array, w: number, h: number, p: Pick<Cand, 'x' | 'y' | 'r'>): boolean {
  const mean = (far: number): number => {
    let sum = 0, k = 0;
    for (const [dx, dy] of DIRS) {
      const x = Math.round(p.x + dx * far), y = Math.round(p.y + dy * far);
      if (x >= 0 && y >= 0 && x < w && y < h) sum += v[y * w + x], k++;
    }
    return k ? sum / k : 0;
  };
  return mean(p.r * 1.5 + 2) > mean(p.r * 3.5 + 6) + 0.07;
}

/** Strong first, but one already chosen close by puts a spot further down the list, so the first ones lie all over the picture. */
function spread(spots: Spot[], long: number): Spot[] {
  const left = spots.slice().sort((a, b) => b.score - a.score);
  const near = left.map(() => 0);
  const out: Spot[] = [];
  const done = new Set<number>();
  while (out.length < left.length) {
    let best = -1, bv = -1;
    for (let i = 0; i < left.length; i++) {
      if (done.has(i)) continue;
      const s = left[i].score / (1 + 0.45 * near[i]);
      if (s > bv) bv = s, best = i;
    }
    done.add(best);
    out.push(left[best]);
    for (let i = 0; i < left.length; i++) if (Math.hypot(left[i].x - left[best].x, left[i].y - left[best].y) < long * 0.055) near[i]++;
  }
  return out;
}

/**
 * A gold thing against something pale or plain (the star on a tree by day): it is no brighter than the wall, but it is what
 * one glitters first. Only a spiky, about round shape, so that a yellow flower pot or a door is left alone.
 */
function goldShapes(rgba: Uint8Array | Uint8ClampedArray, w: number, h: number, mark: Int32Array, stack: Int32Array, member: Int32Array, cands: Cand[], from: number): void {
  const n = w * h, long = Math.max(w, h);
  const sat = (i: number): number => {
    const r = rgba[4 * i], g = rgba[4 * i + 1], b = rgba[4 * i + 2];
    const hi = Math.max(r, g, b);
    return hi ? (hi - Math.min(r, g, b)) / hi : 0;
  };
  const gold = (i: number): boolean => {
    const r = rgba[4 * i], g = rgba[4 * i + 1], b = rgba[4 * i + 2];
    return r > 110 && g > 0.63 * r && g < 0.93 * r && r - b > 0.36 * r;
  };
  const most = Math.ceil((long * 0.07) ** 2);
  let id = from + 1;
  const floor = id;
  for (let start = 0; start < n; start++) {
    if (mark[start] >= floor || !gold(start)) continue;
    id++;
    let top = 0, count = 0, sx = 0, sy = 0, xx = 0, yy = 0, xy = 0;
    stack[top++] = start;
    mark[start] = id;
    while (top) {
      const i = stack[--top];
      const x = i % w, y = (i - x) / w;
      if (count < most) member[count] = i;
      count++;
      sx += x, sy += y, xx += x * x, yy += y * y, xy += x * y;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) {
        if (j >= 0 && mark[j] < floor && gold(j)) mark[j] = id, (stack[top++] = j);
      }
    }
    if (count > most || count < (long * 0.011) ** 2) continue;
    const cx = sx / count, cy = sy / count;
    const a = xx / count - cx * cx + 1 / 12, c = yy / count - cy * cy + 1 / 12, b = xy / count - cx * cy;
    const half = Math.sqrt(((a - c) / 2) ** 2 + b * b);
    const l1 = (a + c) / 2 + half, l2 = Math.max(1 / 12, (a + c) / 2 - half);
    const fill = count / (4 * Math.PI * Math.sqrt(l1 * l2));
    if (l1 > 2.2 * l2 || fill < 0.2 || fill > 0.82) continue;
    let inside = 0, mean = 0, sq = 0;
    for (let k = 0; k < count; k++) {
      const i = member[k];
      inside += sat(i);
      const l = (rgba[4 * i] + rgba[4 * i + 1]) / 510;
      mean += l, sq += l * l;
    }
    inside /= count, mean /= count, sq /= count;
    // metal has light and dark facets
    if (sq - mean * mean < 0.0025) continue;
    const far = Math.sqrt(l1) * 2.6 + 3;
    const round: number[] = [];
    for (const [dx, dy] of DIRS) {
      const x = Math.round(cx + dx * far), y = Math.round(cy + dy * far);
      if (x >= 0 && y >= 0 && x < w && y < h) round.push(sat(y * w + x));
    }
    round.sort((p, q) => p - q);
    if (round.length < 9 || round[Math.floor(round.length * 0.7)] > 0.33 || inside < (round[round.length >> 1] ?? 1) + 0.25) continue;
    cands.push({ x: cx, y: cy, r: Math.sqrt(count / Math.PI), score: 1.2, around: 0.3, hot: false, sx: Math.sqrt(a), sy: Math.sqrt(c), kind: 'gold', stand: 0, body: 0, warm: 0 });
  }
}
