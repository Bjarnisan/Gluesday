/**
 * A pom-pom drawn with fewer shapes while the 3D paper view moves or a hand is at work (RND-226; a prototype, OFF unless
 * `globalThis.__pomQuickOn = true`). A picture there is the sum of many passes, each drawing every ball once in colour and once in each tile
 * of the shadow atlas (lighting.ts): a ball of 2 cm is some 24,000 triangles in each. While things move only a pass or two of a picture is
 * seen, so it is drawn from a lighter copy of the very mesh that was built: a third or a half of the fur (QUICK_EVERY), each fibre wider
 * (as pomMesh widens its fibres when there are fewer than asked for), the bits of a strip of film that lie straight as one, and every other
 * ring of the dull ball inside. Made here from the built mesh, not from the ball's look: what moved it (inWorld, pressPoms, a hand: held.ts) moves the
 * copy too. At rest, in files and in exports the built mesh is drawn as ever (SheetSet.quickPoms, ThreeRenderer.accumulate).
 * No GL here but three's geometry.
 */
import * as THREE from 'three';

/** The switch: off unless turned on. */
export const pomQuickOn = (): boolean => (globalThis as { __pomQuickOn?: boolean }).__pomQuickOn === true;

/** Whether the passes about to be drawn take the lighter balls: on screen only, while something moves, and only if there is a ball. */
export function quickNow(o: { on: boolean; spread: boolean; filing: boolean; interacting: boolean; poms: boolean }): boolean {
  return o.on && o.spread && !o.filing && o.interacting && o.poms;
}

/**
 * One fibre of fur in this many is drawn, each sqrt(that) times as wide. Under the film of a tinsel ball a third is not seen to be fewer
 * (side by side, 64 passes, close up). A plain ball is all fur: a third of it looked like straw close up; a half is a little darker and
 * smoother at the rim, and that is all.
 */
export const QUICK_EVERY = { tinsel: 3, plain: 2 } as const;
/** Bits of a strip of film are drawn as one where no corner of them lies further than this off it, mm (a pixel of a whole card is ~0.13). */
const STRAIGHT_MM = 0.05;

/**
 * The lighter copy, as a recipe on the vertices of the built mesh: its vertex v is k[v] * p[from[v]] + (1 - k[v]) * p[to[v]] (a fibre made
 * wider about its middle line; also where a hand has moved it, as a move keeps such sums), and has every other attribute of from[v].
 */
export interface QuickPlan { from: Uint32Array; to: Uint32Array; k: Float32Array; index: Uint32Array }

type Part = 'inside' | 'fur' | 'film';

/** Its triangles, as pomMesh's Soup put them: a bit with four corners is two triangles on a, a+1, a+2, a+3; a point is one on a, a+1, a+2. */
interface Bit { lo: number; tris: number[] }

function bitsOf(index: Uint32Array): Bit[] | null {
  const n = index.length / 3, out: Bit[] = [];
  const low = (t: number) => Math.min(index[3 * t], index[3 * t + 1], index[3 * t + 2]);
  const is = (t: number, lo: number) => { const s = index[3 * t] + index[3 * t + 1] + index[3 * t + 2], hi = Math.max(index[3 * t], index[3 * t + 1], index[3 * t + 2]); return low(t) === lo && hi === lo + 2 && s === 3 * lo + 3; };
  for (let t = 0; t < n; ) {
    const lo = low(t);
    if (!is(t, lo)) return null;
    if (t + 1 < n && is(t + 1, lo + 1)) (out.push({ lo, tris: [t, t + 1] }), (t += 2));
    else (out.push({ lo, tris: [t] }), (t += 1));
  }
  return out;
}

class Recipe {
  from: number[] = [];
  to: number[] = [];
  k: number[] = [];
  index: number[] = [];
  private at = new Map<number, number>();
  /** Vertex v of the built mesh, the same. */
  same(v: number): number {
    let q = this.at.get(v);
    if (q === undefined) (q = this.from.length), this.at.set(v, q), this.from.push(v), this.to.push(v), this.k.push(1);
    return q;
  }
  /** Vertex v moved away from w, its other corner across, as if the bit were `wide` times as wide. */
  wider(v: number, w: number, wide: number): number {
    const q = this.from.length;
    this.from.push(v), this.to.push(w), this.k.push((1 + wide) / 2);
    return q;
  }
  plan(): QuickPlan { return { from: Uint32Array.from(this.from), to: Uint32Array.from(this.to), k: Float32Array.from(this.k), index: Uint32Array.from(this.index) }; }
}

/** The fur: every `every`-th fibre (a bit with four corners and the point after it), wider. */
function fur(index: Uint32Array, every: number): QuickPlan | null {
  const bits = bitsOf(index);
  if (!bits) return null;
  const r = new Recipe(), wide = Math.sqrt(every);
  // (the fibres lie in no order over the ball: every third is as good as any third)
  let fibre = 0;
  for (let i = 0; i < bits.length; fibre++) {
    const one = bits[i].tris.length === 2 && bits[i + 1]?.tris.length === 1 && bits[i + 1].lo === bits[i].lo + 4 ? [bits[i], bits[i + 1]] : [bits[i]];
    i += one.length;
    if (fibre % every) continue;
    for (const b of one) {
      const map = new Map<number, number>();
      // (its corners come in pairs across it: a, a+1 and a+2, a+3; a point has no pair)
      map.set(b.lo, r.wider(b.lo, b.lo + 1, wide)).set(b.lo + 1, r.wider(b.lo + 1, b.lo, wide));
      if (b.tris.length === 2) map.set(b.lo + 2, r.wider(b.lo + 2, b.lo + 3, wide)).set(b.lo + 3, r.wider(b.lo + 3, b.lo + 2, wide));
      else map.set(b.lo + 2, r.wider(b.lo + 2, b.lo + 2, 1));
      for (const t of b.tris) for (let c = 0; c < 3; c++) r.index.push(map.get(index[3 * t + c])!);
    }
  }
  return r.plan();
}

/** The film: one strip's bits in a row (where one ends the next begins), drawn from the first's start to the last's end while that lies straight. */
function film(index: Uint32Array, p: Float32Array): QuickPlan | null {
  const bits = bitsOf(index);
  if (!bits || bits.some((b) => b.tris.length !== 2)) return null;
  const at = (v: number, k: number) => p[3 * v + k];
  const near = (a: number, b: number) => Math.hypot(at(a, 0) - at(b, 0), at(a, 1) - at(b, 1), at(a, 2) - at(b, 2)) < 1e-4;
  const mid = (a: number, b: number, k: number) => (at(a, k) + at(b, k)) / 2;
  const r = new Recipe();
  const put = (first: Bit, last: Bit) => {
    const map = new Map([[first.lo, first.lo], [first.lo + 1, first.lo + 1], [first.lo + 2, last.lo + 2], [first.lo + 3, last.lo + 3]]);
    for (const t of first.tris) for (let c = 0; c < 3; c++) r.index.push(r.same(map.get(index[3 * t + c])!));
  };
  /** Bits i..j as one: each corner where two of them meet lies on the one from i's start to j's end. */
  const straight = (i: number, j: number): boolean => {
    const a = bits[i].lo, b = bits[j].lo + 2;
    let all = 0;
    const len: number[] = [];
    for (let m = i; m <= j; m++) {
      const s = bits[m].lo;
      all += Math.hypot(mid(s + 2, s + 3, 0) - mid(s, s + 1, 0), mid(s + 2, s + 3, 1) - mid(s, s + 1, 1), mid(s + 2, s + 3, 2) - mid(s, s + 1, 2));
      len.push(all);
    }
    for (let m = i; m < j; m++) {
      const u = len[m - i] / (all || 1), e = bits[m].lo + 2;
      for (const [q, from, to] of [[e, a, b], [e + 1, a + 1, b + 1]])
        if (Math.hypot(...[0, 1, 2].map((k) => at(q, k) - (at(from, k) + u * (at(to, k) - at(from, k))))) > STRAIGHT_MM) return false;
    }
    return true;
  };
  for (let i = 0; i < bits.length; ) {
    let j = i;
    while (j + 1 < bits.length && bits[j + 1].lo === bits[j].lo + 4 && near(bits[j].lo + 2, bits[j + 1].lo) && near(bits[j].lo + 3, bits[j + 1].lo + 1) && straight(i, j + 1)) j++;
    put(bits[i], bits[j]);
    i = j + 1;
  }
  return r.plan();
}

/** The dull ball inside (pompom.ts `inside`): a grid of rings round it; every other ring and side of it. */
function inside(index: Uint32Array, count: number): QuickPlan | null {
  // (rings + 1) * (2 rings + 1) corners
  const rings = Math.round((-3 + Math.sqrt(1 + 8 * count)) / 4), sides = 2 * rings, row = sides + 1;
  if ((rings + 1) * row !== count || rings % 2 || index.length !== 6 * rings * sides) return null;
  // (turned over: inWorld swaps the last two corners of every triangle)
  const turned = index[1] === 1 && index[2] === row;
  if (!turned && !(index[1] === row && index[2] === 1)) return null;
  const r = new Recipe(), tri = (a: number, b: number, c: number) => r.index.push(r.same(a), r.same(turned ? c : b), r.same(turned ? b : c));
  for (let j = 0; j < rings; j += 2) for (let i = 0; i < sides; i += 2) {
    const v = j * row + i, w = v + 2 * row;
    tri(v, w, v + 2);
    tri(v + 2, w, w + 2);
  }
  return r.plan();
}

/** The lighter copy of one part of a ball; null where its mesh is not as pompom.ts makes it (then it is drawn as built). */
export function quickPlan(part: Part, tinsel: boolean, index: Uint32Array, position: Float32Array): QuickPlan | null {
  return part === 'fur' ? fur(index, QUICK_EVERY[tinsel ? 'tinsel' : 'plain']) : part === 'film' ? film(index, position) : inside(index, position.length / 3);
}

/** The copy of `full` (as built, or where a hand has it) the plan makes, into `into` if given. */
export function quickGeometry(plan: QuickPlan, full: THREE.BufferGeometry, into?: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = into ?? new THREE.BufferGeometry(), n = plan.from.length, { from, to, k } = plan;
  for (const [name, a] of Object.entries(full.attributes) as [string, THREE.BufferAttribute][]) {
    const size = a.itemSize, src = a.array as Float32Array;
    let made = g.getAttribute(name) as THREE.BufferAttribute | undefined;
    if (!made || made.array.length !== n * size) g.setAttribute(name, (made = new THREE.BufferAttribute(new (src.constructor as Float32ArrayConstructor)(n * size), size, a.normalized)));
    const out = made.array as Float32Array;
    if (name === 'position') for (let v = 0; v < n; v++) for (let c = 0; c < 3; c++) out[3 * v + c] = k[v] * src[3 * from[v] + c] + (1 - k[v]) * src[3 * to[v] + c];
    else for (let v = 0; v < n; v++) for (let c = 0; c < size; c++) out[size * v + c] = src[size * from[v] + c];
    made.needsUpdate = true;
  }
  if (!g.index) {
    g.setIndex(new THREE.BufferAttribute(plan.index, 1));
    g.addGroup(0, plan.index.length, 0);
  }
  return g;
}
