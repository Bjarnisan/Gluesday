/**
 * The on-screen display of the VHS look (camcorder / VCR): a "> PLAY" marker top-left and the date (and time) stamp
 * bottom-right, in a 5 x 7 dot font. Pure CPU: the text becomes a small RG8 bitmap (R = the dots, G = their dark
 * outline) that the look programs (shaders/screenLook.ts) read at one texel per font dot. Nothing here touches GL.
 *
 * Texture layout (OSD_W x OSD_H texels, row 0 = the first uploaded row):
 *   rows 0 .. 8    the PLAY block (one line)
 *   rows 9 .. 25   the stamp block (up to two lines, right-aligned inside the block)
 * A block is `lines * 8 + 1` dots high (7 glyph rows per line, the outline row shared between lines) and
 * `widest line + 2` dots wide (a 1 dot outline border). One font dot is OSD_DOT_LINES raster lines high on screen.
 */
import { activeStamp, stampLines } from '../../model/capture';
import type { CaptureSettings, StampCorner } from '../../model/types';

export const OSD_W = 128;
export const OSD_H = 32;
/** Raster lines per font dot (a glyph is 7 dots = 21 lines high: 4.4 % of a 480-line frame). */
export const OSD_DOT_LINES = 3;
/** Distance of the blocks from the frame edge, in font dots. */
export const OSD_MARGIN_DOTS = 8;
/** Longest line the bitmap holds (6 dots per character). */
export const OSD_MAX_CHARS = 20;

/** Gap between the PLAY marker and a top-left stamp, in font dots. */
export const OSD_PLAY_GAP_DOTS = 2;

/** Shader code of a stamp corner (u_osdPlay.w): 0 bottom-right, 1 bottom-left, 2 top-right, 3 top-left. */
export function stampCornerCode(corner: StampCorner): number {
  return corner === 'bottom-left' ? 1 : corner === 'top-right' ? 2 : corner === 'top-left' ? 3 : 0;
}

/**
 * Where the stamp block lands, in frame pixels (top-left origin). `osdW` x `osdH` is the block in font dots, a font dot is
 * OSD_DOT_LINES / 480 of the frame height times `scale`; the margin stays unscaled. A top-left stamp sits below the PLAY
 * marker (`playH` dots high, 0 = no marker). The shader (shaders/screenLook.ts) does the same sum.
 */
export function osdRect(corner: StampCorner, scale: number, frameW: number, frameH: number, osdW: number, osdH: number, playH = 0, playW = 0): { x: number; y: number; w: number; h: number } {
  // a minus scale (vhs.stampFit): a tall card is no taller to the camcorder than the 4:3 picture as wide as it
  const high = scale < 0 ? Math.min(frameH, 0.75 * frameW) : frameH;
  const dot = Math.max((high * OSD_DOT_LINES) / 480, 0.001);
  const m = OSD_MARGIN_DOTS * dot;
  // the stamp never grows wider than the frame inside its margins (a 200 % stamp on a narrow card would be cut off)
  const sc = Math.min(Math.abs(scale), Math.max(frameW - 2 * m, dot) / Math.max(osdW * dot, 0.001));
  const w = osdW * dot * sc;
  const h = osdH * dot * sc;
  const right = corner === 'bottom-right' || corner === 'top-right';
  const top = corner === 'top-right' || corner === 'top-left';
  const x = right ? frameW - m - w : m;
  // a top stamp sits below the PLAY marker: always at the left; at the right only when it would run into the marker (narrow card, big stamp)
  const clash = corner === 'top-left' || (corner === 'top-right' && playW > 0 && x < m + (playW + OSD_PLAY_GAP_DOTS) * dot);
  const below = clash && playH > 0 ? (playH + OSD_PLAY_GAP_DOTS) * dot : 0;
  return { x, y: top ? m + below : frameH - m - h, w, h };
}

const PLAY_ROW = 0;
const STAMP_ROW = 9;

/** 5 x 7 glyphs, 7 rows of 5 bits each (bit 4 = the left dot). Anything not listed draws as a space. */
const GLYPHS: Record<string, readonly number[]> = {
  ' ': [0, 0, 0, 0, 0, 0, 0],
  '0': [0b01110, 0b10001, 0b10011, 0b10101, 0b11001, 0b10001, 0b01110],
  '1': [0b00100, 0b01100, 0b00100, 0b00100, 0b00100, 0b00100, 0b01110],
  '2': [0b01110, 0b10001, 0b00001, 0b00010, 0b00100, 0b01000, 0b11111],
  '3': [0b11110, 0b00001, 0b00001, 0b01110, 0b00001, 0b00001, 0b11110],
  '4': [0b00010, 0b00110, 0b01010, 0b10010, 0b11111, 0b00010, 0b00010],
  '5': [0b11111, 0b10000, 0b11110, 0b00001, 0b00001, 0b10001, 0b01110],
  '6': [0b00110, 0b01000, 0b10000, 0b11110, 0b10001, 0b10001, 0b01110],
  '7': [0b11111, 0b00001, 0b00010, 0b00100, 0b01000, 0b01000, 0b01000],
  '8': [0b01110, 0b10001, 0b10001, 0b01110, 0b10001, 0b10001, 0b01110],
  '9': [0b01110, 0b10001, 0b10001, 0b01111, 0b00001, 0b00010, 0b01100],
  A: [0b01110, 0b10001, 0b10001, 0b11111, 0b10001, 0b10001, 0b10001],
  B: [0b11110, 0b10001, 0b10001, 0b11110, 0b10001, 0b10001, 0b11110],
  C: [0b01110, 0b10001, 0b10000, 0b10000, 0b10000, 0b10001, 0b01110],
  D: [0b11100, 0b10010, 0b10001, 0b10001, 0b10001, 0b10010, 0b11100],
  E: [0b11111, 0b10000, 0b10000, 0b11110, 0b10000, 0b10000, 0b11111],
  F: [0b11111, 0b10000, 0b10000, 0b11110, 0b10000, 0b10000, 0b10000],
  G: [0b01110, 0b10001, 0b10000, 0b10111, 0b10001, 0b10001, 0b01111],
  H: [0b10001, 0b10001, 0b10001, 0b11111, 0b10001, 0b10001, 0b10001],
  I: [0b01110, 0b00100, 0b00100, 0b00100, 0b00100, 0b00100, 0b01110],
  J: [0b00111, 0b00010, 0b00010, 0b00010, 0b00010, 0b10010, 0b01100],
  K: [0b10001, 0b10010, 0b10100, 0b11000, 0b10100, 0b10010, 0b10001],
  L: [0b10000, 0b10000, 0b10000, 0b10000, 0b10000, 0b10000, 0b11111],
  M: [0b10001, 0b11011, 0b10101, 0b10101, 0b10001, 0b10001, 0b10001],
  N: [0b10001, 0b11001, 0b10101, 0b10011, 0b10001, 0b10001, 0b10001],
  O: [0b01110, 0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b01110],
  P: [0b11110, 0b10001, 0b10001, 0b11110, 0b10000, 0b10000, 0b10000],
  Q: [0b01110, 0b10001, 0b10001, 0b10001, 0b10101, 0b10010, 0b01101],
  R: [0b11110, 0b10001, 0b10001, 0b11110, 0b10100, 0b10010, 0b10001],
  S: [0b01111, 0b10000, 0b10000, 0b01110, 0b00001, 0b00001, 0b11110],
  T: [0b11111, 0b00100, 0b00100, 0b00100, 0b00100, 0b00100, 0b00100],
  U: [0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b01110],
  V: [0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b01010, 0b00100],
  W: [0b10001, 0b10001, 0b10001, 0b10101, 0b10101, 0b10101, 0b01010],
  X: [0b10001, 0b10001, 0b01010, 0b00100, 0b01010, 0b10001, 0b10001],
  Y: [0b10001, 0b10001, 0b01010, 0b00100, 0b00100, 0b00100, 0b00100],
  Z: [0b11111, 0b00001, 0b00010, 0b00100, 0b01000, 0b10000, 0b11111],
  ':': [0b00000, 0b00100, 0b00100, 0b00000, 0b00100, 0b00100, 0b00000],
  '.': [0b00000, 0b00000, 0b00000, 0b00000, 0b00000, 0b00110, 0b00110],
  "'": [0b00100, 0b00100, 0b01000, 0b00000, 0b00000, 0b00000, 0b00000],
  '-': [0b00000, 0b00000, 0b00000, 0b11111, 0b00000, 0b00000, 0b00000],
  '/': [0b00001, 0b00010, 0b00010, 0b00100, 0b01000, 0b01000, 0b10000],
  // the play triangle
  '>': [0b10000, 0b11000, 0b11100, 0b11110, 0b11100, 0b11000, 0b10000],
};

export const GLYPH_CHARS: readonly string[] = Object.keys(GLYPHS);

/** The 7 rows of a character (uppercased; unknown characters are blank). */
export function glyphRows(ch: string): readonly number[] {
  return GLYPHS[ch.toUpperCase()] ?? GLYPHS[' '];
}

/** Width of a line in font dots (5 per character, 1 between): 0 for an empty line. */
export function textWidthDots(s: string): number {
  return s.length === 0 ? 0 : s.length * 6 - 1;
}

/** One block of the bitmap: size in font dots and its first texture row. */
export interface OsdBlock {
  w: number;
  h: number;
  row: number;
}

export interface Osd {
  /** Value key of everything the bitmap depends on (the renderer re-uploads the texture when it changes). */
  key: string;
  play: OsdBlock | null;
  stamp: OsdBlock | null;
  /** OSD_W x OSD_H texels, 2 bytes each (R = dots, G = outline), 255 or 0. */
  data: Uint8Array;
}

/** What the picture prints, as text lines (empty when it prints nothing). */
export interface OsdText {
  play: string | null;
  stamp: string[];
}

/** The text of the VHS on-screen display of a capture: the VHS look, or a CRT fed by a tape. */
export function osdText(c: CaptureSettings): OsdText {
  const tape = c.mode === 'vhs' || (c.mode === 'crt' && c.crt.signal === 'vhs');
  if (!tape) return { play: null, stamp: [] };
  const s = activeStamp(c);
  const stamp = s && s.device !== 'film' ? stampLines(s.stamp, s.device).map((l) => l.slice(0, OSD_MAX_CHARS)) : [];
  return { play: c.vhs.recOsd ? 'REC' : c.vhs.playOsd ? '> PLAY' : null, stamp };
}

function blockOf(lines: string[], row: number): OsdBlock | null {
  const widest = Math.max(0, ...lines.map((l) => textWidthDots(l)));
  if (lines.length === 0 || widest === 0) return null;
  return { w: widest + 2, h: lines.length * 8 + 1, row };
}

function drawBlock(data: Uint8Array, blk: OsdBlock, lines: string[], align: 'left' | 'right'): void {
  const widest = blk.w - 2;
  const at = (x: number, y: number): number => ((blk.row + y) * OSD_W + x) * 2;
  lines.forEach((line, i) => {
    const x0 = 1 + (align === 'right' ? widest - textWidthDots(line) : 0);
    const y0 = 1 + i * 8;
    for (let k = 0; k < line.length; k++) {
      const rows = glyphRows(line[k]);
      for (let r = 0; r < 7; r++)
        for (let b = 0; b < 5; b++) if (rows[r] & (1 << (4 - b))) data[at(x0 + k * 6 + b, y0 + r)] = 255;
    }
  });
  // the outline: every empty dot next to a glyph dot (8 neighbours), inside the block
  for (let y = 0; y < blk.h; y++)
    for (let x = 0; x < blk.w; x++) {
      if (data[at(x, y)]) continue;
      let hit = false;
      for (let dy = -1; dy <= 1 && !hit; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx >= 0 && ny >= 0 && nx < blk.w && ny < blk.h && data[at(nx, ny)]) { hit = true; break; }
        }
      if (hit) data[at(x, y) + 1] = 255;
    }
}

const EMPTY_OSD: Osd = { key: '-', play: null, stamp: null, data: new Uint8Array(OSD_W * OSD_H * 2) };
let last: Osd = EMPTY_OSD;

/** The bitmap of a capture's on-screen display (memoised on its text: a frame at 20 fps does not rebuild it). */
export function osdFor(c: CaptureSettings): Osd {
  const t = osdText(c);
  const key = JSON.stringify([t.play, t.stamp]);
  if (t.play === null && t.stamp.length === 0) return EMPTY_OSD;
  if (last.key === key) return last;
  const data = new Uint8Array(OSD_W * OSD_H * 2);
  const play = t.play ? blockOf([t.play], PLAY_ROW) : null;
  const stamp = blockOf(t.stamp, STAMP_ROW);
  if (play && t.play) drawBlock(data, play, [t.play], 'left');
  if (stamp) drawBlock(data, stamp, t.stamp, 'right');
  last = { key, play, stamp, data };
  return last;
}

export const NO_OSD: Osd = EMPTY_OSD;
