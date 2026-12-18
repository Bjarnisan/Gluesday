/** Deterministic utilities. All procedural randomness must be seeded so a project re-renders identically. */

/** Harness / test override of the id and seed source (null: crypto, the only source the app uses). */
let seededSource: (() => number) | null = null;

/**
 * Harness and tests only: newId() and randomSeed() draw from a seeded PRNG instead of crypto until
 * this is called with null, so a scene built twice gets the same ids, seeds and seed-derived placement.
 * The app never calls it: its ids stay random.
 */
export function setSeededRandom(seed: number | null): void {
  seededSource = seed === null ? null : mulberry32(seed);
}

function randomU32(n: number): Uint32Array {
  const r = new Uint32Array(n);
  if (!seededSource) return crypto.getRandomValues(r);
  for (let i = 0; i < n; i++) r[i] = Math.floor(seededSource() * 4294967296) >>> 0;
  return r;
}

export function newId(prefix = ''): string {
  const r = randomU32(2);
  return prefix + r[0].toString(36) + r[1].toString(36);
}

export function randomSeed(): number {
  return randomU32(1)[0] >>> 0;
}

/** Mulberry32 PRNG. Returns a function producing floats in [0,1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Hash any number of integers/strings into a 32-bit seed. */
export function hashSeed(...parts: (number | string)[]): number {
  let h = 2166136261 >>> 0;
  for (const p of parts) {
    const s = typeof p === 'number' ? String(p) : p;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    h ^= 0x9e3779b9;
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

export class Rng {
  private next: () => number;
  constructor(seed: number) {
    this.next = mulberry32(seed);
  }
  float(): number {
    return this.next();
  }
  range(min: number, max: number): number {
    return min + (max - min) * this.next();
  }
  int(min: number, maxInclusive: number): number {
    return Math.floor(this.range(min, maxInclusive + 1));
  }
  /** Approximately normal(0,1). */
  gauss(): number {
    let u = 0;
    let v = 0;
    while (u === 0) u = this.next();
    while (v === 0) v = this.next();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }
  chance(p: number): boolean {
    return this.next() < p;
  }
  pick<T>(arr: readonly T[]): T {
    return arr[Math.floor(this.next() * arr.length) % arr.length];
  }
}
