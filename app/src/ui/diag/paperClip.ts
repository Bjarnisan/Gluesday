/**
 * Clip-path outlines for the crash screen's paper (no kit: the crash screen must work when the kit
 * is what broke). Deterministic per seed; pure (tested).
 */

/** Small deterministic PRNG (mulberry32): numbers in [0, 1). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A torn-paper outline: jagged on all four sides, at most `amp` px deep, the same for the same
 * seed. Every point stays inside the box, so nothing outside the element is drawn.
 */
export function tornClipPath(seed: number, opts: { steps?: number; amp?: number } = {}): string {
  const r = rng(seed);
  const n = Math.max(2, Math.round(opts.steps ?? 28));
  const amp = Math.max(0, opts.amp ?? 6);
  const j = () => (r() * amp).toFixed(1);
  const pct = (i: number) => ((i / n) * 100).toFixed(2);
  const pts: string[] = [];
  for (let i = 0; i < n; i++) pts.push(`${pct(i)}% ${j()}px`);
  for (let i = 0; i < n; i++) pts.push(`calc(100% - ${j()}px) ${pct(i)}%`);
  for (let i = n; i > 0; i--) pts.push(`${pct(i)}% calc(100% - ${j()}px)`);
  for (let i = n; i > 0; i--) pts.push(`${j()}px ${pct(i)}%`);
  return `polygon(${pts.join(', ')})`;
}

/** A hand-cut chip outline (buttons, the title strip): six points, at most 3 px in. */
export function chipClip(seed: number): string {
  const r = rng(seed);
  const o = () => (r() * 3).toFixed(1);
  return `polygon(${o()}px ${o()}px, calc(100% - ${o()}px) ${o()}px, 100% calc(50% + ${o()}px), calc(100% - ${o()}px) calc(100% - ${o()}px), ${o()}px calc(100% - ${o()}px), 0 calc(50% - ${o()}px))`;
}
