/**
 * The pressed glue of a place, small: its grids are nearly all bare card (0, or one height over a whole piece), so the same number many
 * times over is noted once. Nothing is lost: unpacked it is the same to the bit. PURE.
 */
import type { PressedGroup } from './pressed';

/** Shorter runs of one number than this are noted as they are. */
const RUN = 4;

/** Numbers of 32 bits as they are stored: a head (how many, and whether one number stands for all), then that number or all of them. */
export function packWords(a: Uint32Array): Uint32Array {
  const out: number[] = [];
  let from = 0;
  const plain = (to: number): void => { if (to > from) { out.push((to - from) << 1); for (let i = from; i < to; i++) out.push(a[i]); } };
  for (let i = 0; i < a.length; ) {
    let j = i + 1;
    while (j < a.length && a[j] === a[i]) j++;
    if (j - i >= RUN) { plain(i); out.push(((j - i) << 1) | 1, a[i]); from = j; }
    i = j;
  }
  plain(a.length);
  return Uint32Array.from(out);
}
export function unpackWords(p: Uint32Array, n: number): Uint32Array {
  const out = new Uint32Array(n);
  for (let i = 0, at = 0; i < p.length; ) {
    const head = p[i++], many = head >>> 1;
    if (head & 1) out.fill(p[i++], at, at + many);
    else { out.set(p.subarray(i, i + many), at); i += many; }
    at += many;
  }
  return out;
}
const bits = (a: Float32Array): Uint32Array => new Uint32Array(a.buffer, a.byteOffset, a.length);

type Over = NonNullable<PressedGroup['over']>;
/** A group with its grids packed. `top`: absent where it is the underside and the glue on it, as over.ts lays it. `base`: what it differs in from the ground. */
export interface PackedGroup {
  rest: Omit<PressedGroup, 'over' | 'under' | 'part'>;
  part: Omit<PressedGroup['part'], 'shape'> & { shape: Omit<PressedGroup['part']['shape'], 'height'> };
  n: number;
  height: Uint32Array;
  under: Omit<PressedGroup['under'], 'mask' | 'gap'> & { n: number; mask: Uint32Array; gap: Uint32Array };
  over?: Omit<Over, 'top' | 'base' | 'ground'> & { top?: Uint32Array; base: Uint32Array; ground: Uint32Array };
}

export function packGroup(g: PressedGroup): PackedGroup {
  const { over, under, part, ...rest } = g, { shape: { height, ...shape }, ...where } = part, { mask, gap, ...grid } = under;
  const ground = over && bits(over.ground), base = over && bits(over.base);
  return {
    rest, part: { ...where, shape }, n: height.length, height: packWords(bits(height)),
    under: { ...grid, n: mask.length, mask: packWords(Uint32Array.from(mask)), gap: packWords(bits(gap)) },
    ...(over ? { over: {
      w: over.w, h: over.h, cell: over.cell, ground: packWords(ground!), base: packWords(base!.map((v, k) => v ^ ground![k])),
      ...(over.top.every((v, k) => Object.is(v, Math.fround(over.base[k] + height[k]))) ? {} : { top: packWords(bits(over.top)) }),
    } } : {}),
  };
}

export function unpackGroup(p: PackedGroup): PressedGroup {
  const floats = (a: Uint32Array, n: number): Float32Array => new Float32Array(unpackWords(a, n).buffer);
  const height = floats(p.height, p.n), { n, mask, gap, ...grid } = p.under;
  let over: Over | undefined;
  if (p.over) {
    const ground = unpackWords(p.over.ground, p.n), base = new Float32Array(unpackWords(p.over.base, p.n).map((v, k) => v ^ ground[k]).buffer);
    over = { w: p.over.w, h: p.over.h, cell: p.over.cell, top: p.over.top ? floats(p.over.top, p.n) : base.map((v, k) => v + height[k]), base, ground: new Float32Array(ground.buffer) };
  }
  return { ...p.rest, part: { ...p.part, shape: { ...p.part.shape, height } }, under: { ...grid, mask: Uint8Array.from(unpackWords(mask, n)), gap: floats(gap, n) }, ...(over ? { over } : {}) };
}
