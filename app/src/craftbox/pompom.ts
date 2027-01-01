/**
 * A pom-pom ball glued on the card (RND-226): a soft heart of fine dyed fibres that all come from its middle, and in a tinsel one long thin
 * strips of metal film between them, standing out all round past the heart. What it is made of is worked out here, once for all views: the
 * strips are painted for Standard (pomSprite.ts), and are shapes in 3D paper and in a photo (pomMesh). Looked at from one real ball of some 4 cm
 * under a hard lamp: strips of about 0.4 mm, most ending at one trimmed distance, a few much longer and bent; next to no white in what flashes.
 *
 * Its own frame: mm at scale 1, x and y as on the card (y down) round the spot it is glued to, z up from what it stands on.
 */
import { decodeBurn, sampleBurn, type BurnMap } from '../model/burn';
import { finish } from '../util/steps';
import { mulberry32 } from '../util/random';

export type V3 = [number, number, number];

export interface PomLook {
  /** Across, to where most of it ends. */
  sizeMm: number;
  seed: number;
  /** 1 - the skill of who glued it on. */
  slop: number;
  /** With strips of film; else plain fluff. */
  tinsel: boolean;
  /** What a fire left of it (CraftLayer.bodyV). */
  fire?: PomFire;
}

/** Fire at a ball: how brown and how far burnt away it is at a spot seen from above (mm, its own frame), each 0..1, a little smoothed; and how much of it all is lost. */
export interface PomFire { key: string; lost: number; at(x: number, y: number): readonly [scorch: number, gone: number]; /** ... all round there: what draws the ball together pulls at its neighbours. */ about(x: number, y: number): readonly [number, number] }

/** `pxPerMm`: px of the map's own coordinates to a mm at scale 1. */
export function pomFire(map: BurnMap, pxPerMm: number, sizeMm: number): PomFire {
  const g = decodeBurn(map), R = sizeMm / 2, ring = (r: number, k: number): [number, number] => [r * R * Math.cos(k * 0.7854), r * R * Math.sin(k * 0.7854)];
  const near = [[0, 0], ...Array.from({ length: 8 }, (_, k) => ring(0.13, k))], wide = [...near, ...[0.3, 0.5].flatMap((r) => Array.from({ length: 8 }, (_, k) => ring(r, k + r)))];
  const over = (spots: number[][]) => (x: number, y: number): readonly [number, number] => {
    let s = 0, gone = 0;
    for (const [dx, dy] of spots) { const X = (x + dx) * pxPerMm, Y = (y + dy) * pxPerMm; s += sampleBurn(g, g.scorch, X, Y); gone += sampleBurn(g, g.gone, X, Y); }
    return [s / spots.length, gone / spots.length];
  }, at = over(near);
  let lost = 0, all = 0;
  for (let j = -7.5; j < 8; j++) for (let i = -7.5; i < 8; i++) if (i * i + j * j < 64) { const [s, gone] = at((i / 8) * R, (j / 8) * R); lost += Math.max(gone, 0.35 * s); all++; }
  return { key: `${map.x0}|${map.y0}|${map.cell}|${map.w}|${map.data}|${pxPerMm}`, lost: lost / all, at, about: over(wide) };
}

/**
 * How light a fibre is is kept as one number, its tone: 0.85 and more in whole wool. From there down to CHAR it is singed, browner and then black (toneOf: what its
 * colour is multiplied by).
 */
const WHOLE = 0.85, CHAR = 0.46;
export const toneOf = (kept: number): number => (kept >= WHOLE ? kept : Math.max(0.05, 0.05 + ((kept - CHAR) / (WHOLE - CHAR)) * (WHOLE - 0.05)));
/** (no two black fibres are quite alike either) */
const blackened = (tone: number, char: number): number => tone + (CHAR + 0.09 * (Math.min(1.5, tone) - 0.8) - tone) * char;
/**
 * Wool does not burn to a hole: it draws together where the fire is and is left as a crust. So the ball stays a ball: smaller all over by what it lost, much
 * smaller and black on the side that burnt. `k`: how near the middle a spot has come, `char`: how black it is, both for a spot of the whole ball (from above).
 */
export interface Singed { mid: V3; k(x: number, y: number): number; char(x: number, y: number): number; move(p: V3, k: number): V3 }
export function singed(look: PomLook, { mid }: PomForm): Singed | null {
  const { fire } = look;
  if (!fire) return null;
  const all = 1 - 0.24 * fire.lost, low: V3 = [mid[0], mid[1], mid[2] * all], soft = (v: number): number => v * v * (3 - 2 * v);
  return {
    mid: low,
    k: (x, y) => { const [s, gone] = fire.about(x, y); return all * (1 - 0.1 * s) * (1 - 0.36 * Math.min(1, gone)); },
    char: (x, y) => { const [s, gone] = fire.at(x, y); return soft(Math.min(1, Math.max(0, (Math.max(s, gone) - 0.15) / 0.65))); },
    move: (p, k) => onCard(add(low, add(p, mid, -1), k), low, 0.05),
  };
}

/** The heart of a ball: its radius, how high its middle is over the card, and which way it was pressed on (a unit, times how far askew). */
export interface PomForm {
  /** Half its size: most strips end here. */
  R: number;
  /** Of the soft heart. */
  core: number;
  mid: V3;
  /** Middles of the tufts the yarn has come apart in, and how far each reaches (share of `core`). */
  tufts: { way: V3; far: number }[];
}

export interface PomStrip {
  /** Its middle line, from inside the heart to its end. */
  line: V3[];
  /** Across it, a unit, at every point of the line. */
  across: V3[];
  wide: number;
  /** No two are quite one colour. */
  tone: number;
  /** One of the few that got away from the scissors. */
  long: boolean;
}

export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** How high the highest strip can stand, mm. */
export const pomTopMm = (sizeMm: number): number => sizeMm * 1.38;

/** A film strip is about this wide on a ball of 4 cm; on small balls it is cut a little finer. */
const stripMm = (sizeMm: number): number => 0.34 * Math.min(1, Math.max(0.55, 0.45 + sizeMm / 72));

function anyWay(rnd: () => number): V3 {
  const z = 2 * rnd() - 1, a = 2 * Math.PI * rnd(), r = Math.sqrt(1 - z * z);
  return [r * Math.cos(a), r * Math.sin(a), z];
}

export function pomForm(look: PomLook): PomForm {
  const rnd = mulberry32(look.seed ^ 0x51f0a3), R = look.sizeMm / 2, core = R * (look.tinsel ? 0.79 : 0.95);
  // (a careless hand leans on it: it is flatter, and has slid a little to one side)
  const press = 0.9 - 0.1 * look.slop * rnd(), a = 2 * Math.PI * rnd(), slid = 0.12 * look.slop * R * rnd();
  const count = Math.round(Math.min(170, Math.max(16, (4 * Math.PI * core * core) / 26)));
  const tufts = Array.from({ length: count }, (_, i) => {
    // (evenly over the ball, then each pushed about)
    const z = 1 - (2 * (i + 0.5)) / count, q = i * 2.39996, r = Math.sqrt(1 - z * z), jog = 1.5 / Math.sqrt(count);
    return { way: unit(add([r * Math.cos(q), r * Math.sin(q), z], anyWay(rnd), jog)), far: 0.93 + 0.09 * rnd() };
  });
  return { R, core, mid: [Math.cos(a) * slid, Math.sin(a) * slid, core * press], tufts };
}

/** What would go through the card is turned aside by it, outwards. */
export function onCard(p: V3, mid: V3, least = 0.08): V3 {
  if (p[2] >= least) return p;
  const x = p[0] - mid[0], y = p[1] - mid[1], l = Math.hypot(x, y) || 1, out = 0.55 * (least - p[2]);
  return [p[0] + (x / l) * out, p[1] + (y / l) * out, least];
}

/** The strips of film. None on a plain one. */
export function pomStrips(look: PomLook, form = pomForm(look)): PomStrip[] {
  if (!look.tinsel) return [];
  const rnd = mulberry32(look.seed ^ 0x9e11), { R, core, mid } = form, wide = stripMm(look.sizeMm), out: PomStrip[] = [];
  // (as many as cover the same share of the rim on a small ball as on a large one)
  const all = Math.round((16 * R) / wide), few = Math.round(5 + R / 4);
  let bunch: V3 = [0, 0, 1], left = 0, tall = 1;
  for (let i = 0; i < all + few; i++) {
    const long = i >= all;
    // (they were wound in with the yarn: two to six of them come out close together)
    if (left-- <= 0 || long) { left = 1 + Math.floor(rnd() * 5); bunch = anyWay(rnd); tall = 0.95 + 0.08 * rnd(); }
    const way = unit(add(bunch, anyWay(rnd), 0.2 * Math.sqrt(rnd()))), lean = anyWay(rnd), much = 0.12 + 0.75 * rnd() * rnd();
    // (they stand every which way, not like the spines of an urchin)
    const go = unit(add(way, lean, much));
    // most end where the ball was trimmed; some were caught further in
    const short = !long && rnd() < 0.3, far = long ? R * (1.12 + 0.55 * rnd()) : R * tall * (short ? 0.8 + 0.16 * rnd() : 0.95 + 0.1 * rnd());
    const bend = anyWay(rnd), kink = long ? 0.55 * rnd() : rnd() < 0.1 + 0.2 * look.slop ? 0.3 * rnd() : 0.05 * rnd();
    const parts = long ? 6 : 3, from = 0.66 * core, line: V3[] = [];
    for (let k = 0; k <= parts; k++) {
      const u = k / parts, r = from + (far - from) * u, off = kink * (far - from) * u * u;
      line.push(onCard(add(add(add(mid, way, from), go, r - from), bend, off), mid));
    }
    const twist0 = Math.PI * rnd(), turns = (rnd() - 0.5) * (rnd() < 0.25 ? 2.2 : 0.5);
    const across = line.map((_, k): V3 => {
      const run = unit(add(line[Math.min(parts, k + 1)], line[Math.max(0, k - 1)], -1)), u = unit(cross(run, Math.abs(run[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), v = cross(run, u), t = twist0 + (turns * k) / parts;
      return unit(add([u[0] * Math.cos(t), u[1] * Math.cos(t), u[2] * Math.cos(t)], v, Math.sin(t)));
    });
    out.push({ line, across, wide: wide * (0.88 + 0.24 * rnd()), tone: 0.85 + 0.3 * rnd(), long });
  }
  const burnt = singed(look, form);
  // (thin film is the first to go: it shrivels to the wool, and where that burnt there is none left)
  if (burnt) return out.flatMap((s) => {
    const [x, y] = add(mid, unit(add(s.line[0], mid, -1)), core), char = burnt.char(x, y), k = burnt.k(x, y);
    if (look.fire!.at(x, y)[1] > 0.4) return [];
    const short = 1 - 0.45 * char, from = s.line[0];
    return [{ ...s, line: s.line.map((p) => burnt.move(add(from, add(p, from, -1), short), k)), tone: blackened(s.tone, char) }];
  });
  return out;
}

/** One soft fibre: from, over, to; how light it is against the others. */
export interface PomFibre { a: V3; b: V3; c: V3; tone: number; stray: boolean }

/** The fibres of the heart's outer part, `each` for every mm2 of it. Those further in are not seen (pomMesh puts a dull ball there). */
export function* pomFibres(look: PomLook, each: number, form = pomForm(look)): Generator<PomFibre> {
  const burnt = singed(look, form), rnd = mulberry32(look.seed ^ 0x3c6ef3), { core, mid, tufts } = form, all = Math.round(4 * Math.PI * core * core * each), wide = 1.75 / Math.sqrt(tufts.length);
  for (let i = 0; i < all; i++) {
    // (half of them lie evenly between the tufts, or it would have bald spots)
    const t = i % 2 ? tufts[Math.floor(rnd() * tufts.length)] : null, away = wide * Math.sqrt(rnd()), dir = t ? unit(add(t.way, anyWay(rnd), away)) : anyWay(rnd);
    // (a tuft is a little lower towards its rim: there it parts from the next)
    const top = core * (t ? t.far * (1 - 0.07 * (away / wide) ** 2) : 0.9 + 0.04 * rnd()), stray = rnd() < 0.012;
    const to = top * (stray ? 1.05 + 0.1 * rnd() : 1 - 0.24 * rnd() * rnd()), long = core * (0.12 + 0.2 * rnd());
    const a = add(mid, unit(add(dir, anyWay(rnd), 0.2)), Math.max(0.5 * core, to - long)), c = add(mid, dir, to), curl = anyWay(rnd), bow = long * 0.3 * rnd();
    const bend = add([(a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2], curl, bow), tone = rnd() < 0.05 ? 1.7 + 0.5 * rnd() : 0.85 + 0.3 * rnd();
    if (burnt) {
      const [x, y] = add(mid, dir, core), k = burnt.k(x, y), char = burnt.char(x, y), go = (p: V3): V3 => burnt.move(p, k);
      yield { a: go(a), b: go(bend), c: go(c), tone: blackened(tone, char), stray: stray && char < 0.3 };
      continue;
    }
    yield { a: onCard(a, mid), b: onCard(bend, mid), c: onCard(c, mid), tone, stray };
  }
}

/** Per vertex, in the ball's own frame; `shade`: how light its fibre is, and how far out it is (0 middle, 1 rim of the heart, above 1 past it). */
export interface PomPart { position: Float32Array; normal: Float32Array; index: Uint32Array; shade: Float32Array }

export class Soup {
  p: number[] = [];
  n: number[] = [];
  i: number[] = [];
  s: number[] = [];
  /** A thin flat bit from a to b, `sa` and `sb` across it; it turns left seen from where its flat side looks. `round`: lit as the ball is there, not as the flat bit it is. `wb` 0: it ends in a point. */
  strip(a: V3, b: V3, sa: V3, sb: V3, wa: number, wb: number, tone: number, ra: number, rb: number, round?: V3): void {
    const run = add(b, a, -1), n = unit(cross(sa, run)), at = this.p.length / 3;
    if (!(Math.hypot(run[0], run[1], run[2]) > 1e-4)) return;
    const put = (q: V3, s: V3, w: number, r: number): void => { this.p.push(...add(q, s, w)); this.n.push(...(round ? unit(add(q, round, -1)) : n)); this.s.push(tone, r); };
    put(a, sa, -wa / 2, ra);
    put(a, sa, wa / 2, ra);
    put(b, sb, -wb / 2, rb);
    if (wb) put(b, sb, wb / 2, rb);
    this.i.push(at, at + 1, at + 2);
    if (wb) this.i.push(at + 1, at + 3, at + 2);
  }
  part(): PomPart { return { position: Float32Array.from(this.p), normal: Float32Array.from(this.n), index: Uint32Array.from(this.i), shade: Float32Array.from(this.s) }; }
}

/** The dull inside: a ball of `share` of the heart. */
function inside(look: PomLook, form: PomForm, share: number, rings: number): PomPart {
  const b = new Soup(), { core, mid } = form, burnt = singed(look, form), sides = 2 * rings;
  for (let j = 0; j <= rings; j++) for (let i = 0; i <= sides; i++) {
    const t = (Math.PI * j) / rings, q = (2 * Math.PI * i) / sides, n: V3 = [Math.sin(t) * Math.cos(q), Math.sin(t) * Math.sin(q), Math.cos(t)];
    const [x, y] = add(mid, n, core), p = add(mid, n, core * share);
    b.p.push(...(burnt ? burnt.move(p, burnt.k(x, y)) : onCard(p, mid, 0.05)));
    b.n.push(...n);
    b.s.push(burnt ? 1 + (CHAR - 1) * burnt.char(x, y) : 1, share);
    if (j < rings && i < sides) { const v = j * (sides + 1) + i; b.i.push(v, v + sides + 1, v + 1, v + 1, v + sides + 1, v + sides + 2); }
  }
  return b.part();
}

/**
 * How fine a ball is made: fibres for a mm2 of its heart and how wide one is (thicker when there are few). For a photo, and for a view that is drawn many times a second.
 * (22 of 0.055 mm look the same in a photo and make a close-up of a ball three times as slow.) `inside`: how large the dull ball in its middle is, share of the heart; `most`: no more fibres than that.
 */
export const POM_FINE = { photo: { each: 11, hairMm: 0.08, inside: 0.62, most: 60000 }, live: { each: 8, hairMm: 0.14, inside: 0.86, most: 14000 } };

/** A ball as shapes: thin strips with one side, for the renderer to give the other. */
type PomFine = { each: number; hairMm: number; inside: number; most: number };
export const pomMesh = (look: PomLook, fine: PomFine): { inside: PomPart; fur: PomPart; film: PomPart } => finish(pomMeshSteps(look, fine));
/** pomMesh() in small parts. */
export function* pomMeshSteps(look: PomLook, fine: PomFine): Generator<void, { inside: PomPart; fur: PomPart; film: PomPart }> {
  // (plain fluff is all one sees of a ball without film: more of it. Fewer than asked for are so much wider)
  const form = pomForm(look), wanted = 4 * Math.PI * form.core ** 2 * fine.each * (look.tinsel ? 1 : 1.3), fewer = Math.min(1, fine.most / wanted), each = fine.each * (look.tinsel ? 1 : 1.3) * fewer, hairMm = fine.hairMm / Math.sqrt(fewer);
  const fur = new Soup(), film = new Soup(), { core } = form, now = singed(look, form), mid = now?.mid ?? form.mid, far = (p: V3): number => Math.hypot(p[0] - mid[0], p[1] - mid[1], p[2] - mid[2]) / core / (now ? now.k(p[0], p[1]) : 1);
  const turn = mulberry32(look.seed ^ 0x77aa);
  let some = 0;
  for (const f of pomFibres(look, each, form)) {
    if (++some % 2000 === 0) yield;
    const run = unit(add(f.c, f.a, -1)), u = unit(cross(run, Math.abs(run[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), v = cross(run, u), t = Math.PI * turn(), side = add([u[0] * Math.cos(t), u[1] * Math.cos(t), u[2] * Math.cos(t)], v, Math.sin(t)), w = f.stray ? 0.6 * hairMm : hairMm;
    fur.strip(f.a, f.b, side, side, w, 0.85 * w, f.tone, far(f.a), far(f.b), mid);
    fur.strip(f.b, f.c, side, side, 0.85 * w, 0, f.tone, far(f.b), far(f.c), mid);
  }
  for (const s of pomStrips(look, form)) for (let k = 1; k < s.line.length; k++) film.strip(s.line[k - 1], s.line[k], s.across[k - 1], s.across[k], s.wide, s.wide, s.tone, far(s.line[k - 1]), far(s.line[k]));
  yield;
  return { inside: inside(look, form, look.tinsel ? fine.inside : 0.93 * fine.inside, look.fire ? 32 : 20), fur: fur.part(), film: film.part() };
}
