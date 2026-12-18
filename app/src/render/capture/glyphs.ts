/**
 * Glyph atlas of the capture stamps (CAPTURE design 4: "a 512 x 64 image baked once on the CPU"). OWNER: render agent.
 *
 * Phase A holds the film camera's LED date back: 7-segment digits 0-9, the apostrophe and a blank, slanted like the
 * real imprint. It is rasterised analytically here (not with canvas 2D text: the same bytes on every machine, and the
 * tests can read it). Each glyph cell is CELL_W x ATLAS_H px; the digit box is GLYPH_H px tall with its baseline at
 * BASE_Y (row 0 = top). Channels: R = the LED core coverage, G = its glow (the core blurred, sigma HALO_SIGMA px:
 * light scattered in the film base around the burned-in digit). Phase B adds the OSD block font to the free cells
 * on the right (x >= GLYPHS.length * CELL_W).
 */
export const ATLAS_W = 512;
export const ATLAS_H = 64;
export const CELL_W = 40;
/** Digit box height (atlas px) = the stamp's glyph height. */
export const GLYPH_H = 36;
/** Baseline row of the digit box (its bottom), from the top. */
export const BASE_Y = 50;
/** Left edge of a char's advance inside its cell (atlas px). */
export const CELL_PAD = 7;
/** Glyph advance / glyph height (model/captureLayout stampTextHeight's `advance`). */
export const ADVANCE = 0.72;
export const HALO_SIGMA = 3;
/** Cells, in order: '0'..'9', apostrophe, blank. */
export const GLYPHS = "0123456789' ";

/** Atlas cell of a character (blank for anything the atlas does not hold). */
export function glyphIndex(ch: string): number {
  const i = GLYPHS.indexOf(ch);
  return i < 0 ? GLYPHS.length - 1 : i;
}

/** The cells of a stamp line (one per character). */
export function glyphCodes(line: string): number[] {
  return [...line].map(glyphIndex);
}

// 7 segments: a top, b top right, c bottom right, d bottom, e bottom left, f top left, g middle
const SEGS: Record<string, string> = {
  '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg',
};
/** Digit box width / height, stroke width / height, gap at the segment joints / height, slant (x per y up). */
const DW = 0.5;
const SW = 0.13;
const GAP = 0.035;
const SLANT = Math.tan((8 * Math.PI) / 180);

type Seg = [number, number, number, number];
/** Segment centre lines in glyph units (x right, y up, 0..DW x 0..1), shortened by the joint gap. */
function segLines(): Record<string, Seg> {
  const x0 = SW / 2;
  const x1 = DW - SW / 2;
  const y0 = SW / 2;
  const y1 = 0.5;
  const y2 = 1 - SW / 2;
  const g = GAP + SW / 2;
  return {
    a: [x0 + g, y2, x1 - g, y2],
    g: [x0 + g, y1, x1 - g, y1],
    d: [x0 + g, y0, x1 - g, y0],
    f: [x0, y1 + g, x0, y2 - g],
    b: [x1, y1 + g, x1, y2 - g],
    e: [x0, y0 + g, x0, y1 - g],
    c: [x1, y0 + g, x1, y1 - g],
  };
}

function distSeg(px: number, py: number, s: Seg): number {
  const dx = s[2] - s[0];
  const dy = s[3] - s[1];
  const l2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - s[0]) * dx + (py - s[1]) * dy) / l2));
  return Math.hypot(px - s[0] - t * dx, py - s[1] - t * dy);
}

/** Core coverage (0..1) of glyph `ch` at atlas-cell px (x, y), pixel centre, 4 x 4 supersampled. */
function coverage(ch: string, x: number, y: number): number {
  let segs: Seg[];
  const L = segLines();
  if (SEGS[ch]) segs = [...SEGS[ch]].map((k) => L[k]);
  else if (ch === "'") segs = [[DW * 0.75, 0.98, DW * 0.62, 0.72]];
  else return 0;
  let hit = 0;
  for (let sy = 0; sy < 4; sy++)
    for (let sx = 0; sx < 4; sx++) {
      const ax = x + (sx + 0.5) / 4;
      const ay = y + (sy + 0.5) / 4;
      // glyph units: v up from the baseline, u right from the advance start (+ centred in the advance), unslanted
      const v = (BASE_Y - ay) / GLYPH_H;
      const u = (ax - CELL_PAD) / GLYPH_H - (ADVANCE - DW) / 2 - SLANT * (v - 0.5);
      let d = Infinity;
      for (const s of segs) d = Math.min(d, distSeg(u, v, s));
      // rounded strokes, the LED's soft edge (0.04 glyph heights)
      if (d < SW / 2) hit += 1;
    }
  return hit / 16;
}

let atlas: Uint8Array | null = null;

/** The atlas (RGBA8, ATLAS_W x ATLAS_H, row 0 = top). Built once. */
export function glyphAtlas(): Uint8Array {
  if (atlas) return atlas;
  const core = new Float32Array(ATLAS_W * ATLAS_H);
  [...GLYPHS].forEach((ch, i) => {
    for (let y = 0; y < ATLAS_H; y++) for (let x = 0; x < CELL_W; x++) core[y * ATLAS_W + i * CELL_W + x] = coverage(ch, x, y);
  });
  // a slightly soft core (the LED image is out of focus through the film base): 3-tap [1 2 1] / 4 both ways
  const soft = blur(core, [0.25, 0.5, 0.25]);
  const r = HALO_SIGMA;
  const k: number[] = [];
  for (let i = -3 * r; i <= 3 * r; i++) k.push(Math.exp(-(i * i) / (2 * r * r)));
  const ks = k.reduce((a, b) => a + b, 0);
  const halo = blur(soft, k.map((v) => v / ks));
  const out = new Uint8Array(ATLAS_W * ATLAS_H * 4);
  for (let i = 0; i < ATLAS_W * ATLAS_H; i++) {
    out[i * 4] = Math.round(Math.min(1, soft[i]) * 255);
    out[i * 4 + 1] = Math.round(Math.min(1, halo[i]) * 255);
    out[i * 4 + 3] = 255;
  }
  atlas = out;
  return out;
}

/** Separable blur inside each glyph cell (cells never bleed into each other). */
function blur(src: Float32Array, k: number[]): Float32Array {
  const h = (k.length - 1) / 2;
  const tmp = new Float32Array(src.length);
  const out = new Float32Array(src.length);
  for (let y = 0; y < ATLAS_H; y++)
    for (let x = 0; x < ATLAS_W; x++) {
      const c0 = Math.floor(x / CELL_W) * CELL_W;
      let s = 0;
      for (let i = -h; i <= h; i++) {
        const xx = x + i;
        if (xx >= c0 && xx < c0 + CELL_W) s += src[y * ATLAS_W + xx] * k[i + h];
      }
      tmp[y * ATLAS_W + x] = s;
    }
  for (let y = 0; y < ATLAS_H; y++)
    for (let x = 0; x < ATLAS_W; x++) {
      let s = 0;
      for (let i = -h; i <= h; i++) {
        const yy = y + i;
        if (yy >= 0 && yy < ATLAS_H) s += tmp[yy * ATLAS_W + x] * k[i + h];
      }
      out[y * ATLAS_W + x] = s;
    }
  return out;
}
