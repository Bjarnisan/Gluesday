import { describe, expect, it } from 'vitest';
import rendererSrc from '../Renderer.ts?raw';
import { DEFAULT_CAPTURE, migrateFinish, normalizeCapture } from '../../model/capture';
import type { CaptureMode, CaptureSettings } from '../../model/types';
import { CAPTURE_MODES } from '../../model/types';
import { GLYPH_CHARS, OSD_H, OSD_W, glyphRows, osdFor, osdRect, osdText, stampCornerCode, textWidthDots } from '../capture/osd';
import { NO_LOOK, lookTimeFor, screenLookFor } from '../capture/screenLook';
import { LOOK_EXPORT_FS, PRESENT_LOOK_FS, PRESENT_LOOK_VIEW_FS } from '../shaders/screenLook';

const cap = (m: CaptureMode, patch: Partial<CaptureSettings> = {}): CaptureSettings => ({ ...DEFAULT_CAPTURE, mode: m, ...patch });
const vhs = (v: Partial<CaptureSettings['vhs']> = {}, over: Partial<CaptureSettings> = {}): CaptureSettings => cap('vhs', { vhs: { ...DEFAULT_CAPTURE.vhs, ...v }, ...over });

/** The dot at (x, y) of a block as 'R' (glyph), 'G' (outline) or '.' */
function dots(data: Uint8Array, row: number, x: number, y: number): string {
  const i = ((row + y) * OSD_W + x) * 2;
  return data[i] ? 'R' : data[i + 1] ? 'G' : '.';
}

describe('toggle defaults', () => {
  it('Animate and the PLAY marker are off by default, the date stamp is on', () => {
    expect(DEFAULT_CAPTURE.vhs.animate).toBe(false);
    expect(DEFAULT_CAPTURE.vhs.playOsd).toBe(false);
    expect(DEFAULT_CAPTURE.vhs.stamp.show).toBe(true);
  });
  it('a file without the field reads as off; a boolean is kept, anything else is the default', () => {
    expect(normalizeCapture({ vhs: {} }, DEFAULT_CAPTURE).vhs.animate).toBe(false);
    expect(normalizeCapture({ vhs: { animate: true } }, DEFAULT_CAPTURE).vhs.animate).toBe(true);
    expect(normalizeCapture({ vhs: { animate: 'yes' } }, DEFAULT_CAPTURE).vhs.animate).toBe(false);
  });
  it('the default look is still: no animation, no time', () => {
    expect(screenLookFor(cap('vhs')).animate).toBe(false);
    expect(lookTimeFor(screenLookFor(cap('vhs')), 123456)).toBe(0);
  });
});

describe('OSD text', () => {
  it('VHS prints the date stamp, NTSC as DEC 24 1994 and PAL as 24.12.1994', () => {
    expect(osdText(vhs()).stamp).toEqual(['DEC 24 1994']);
    expect(osdText(vhs({ system: 'pal' })).stamp).toEqual(['24.12.1994']);
  });
  it('the time is a second line', () => {
    const stamp = { show: true, date: '2026-12-21', time: '19:42' };
    expect(osdText(vhs({ stamp })).stamp).toEqual(['DEC 21 2026', '7:42 PM']);
    expect(osdText(vhs({ stamp, system: 'pal' })).stamp).toEqual(['21.12.2026', '19:42']);
  });
  it('a hidden stamp prints nothing; the PLAY marker only when asked', () => {
    expect(osdText(vhs({ stamp: { ...DEFAULT_CAPTURE.vhs.stamp, show: false } })).stamp).toEqual([]);
    expect(osdText(vhs()).play).toBeNull();
    expect(osdText(vhs({ playOsd: true })).play).toBe('> PLAY');
  });
  it('a CRT shows it only while a tape plays on it; film and the other modes never', () => {
    expect(osdText(cap('crt')).stamp).toEqual([]);
    expect(osdText(cap('crt', { crt: { ...DEFAULT_CAPTURE.crt, signal: 'vhs' } })).stamp).toEqual(['DEC 24 1994']);
    for (const m of CAPTURE_MODES) {
      if (m === 'vhs' || m === 'crt') continue;
      expect(osdFor(cap(m)).play, m).toBeNull();
      expect(osdFor(cap(m)).stamp, m).toBeNull();
    }
  });
});

describe('OSD bitmap layout', () => {
  it('has a glyph for every character the stamps use', () => {
    for (const ch of "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ :.'-/>") expect(GLYPH_CHARS, ch).toContain(ch);
    expect(glyphRows('x')).toEqual(glyphRows('X'));
    expect(glyphRows('~')).toEqual(glyphRows(' '));
    for (const ch of GLYPH_CHARS) expect(glyphRows(ch)).toHaveLength(7);
  });
  it('5 dots per character, 1 between', () => {
    expect(textWidthDots('')).toBe(0);
    expect(textWidthDots('A')).toBe(5);
    expect(textWidthDots('DEC 24 1994')).toBe(11 * 6 - 1);
  });
  it('the blocks fit the texture and do not overlap', () => {
    const o = osdFor(vhs({ playOsd: true, stamp: { show: true, date: '1994-12-24', time: '19:42' } }));
    expect(o.data.length).toBe(OSD_W * OSD_H * 2);
    expect(o.play).toEqual({ w: 6 * 6 - 1 + 2, h: 9, row: 0 }); // "> PLAY": 6 characters + the 1 dot outline border
    expect(o.stamp!.row).toBeGreaterThanOrEqual(o.play!.row + o.play!.h);
    expect(o.stamp!.row + o.stamp!.h).toBeLessThanOrEqual(OSD_H);
    expect(o.stamp!.w).toBeLessThanOrEqual(OSD_W);
    expect(o.stamp!.h).toBe(17);
  });
  it('a glyph dot is R, the ring around it G, and the block border is clear of dots', () => {
    const o = osdFor(vhs({ playOsd: true }));
    const p = o.play!;
    // '>' is the first character: its top-left dot (bit 4 of row 0) sits at (1, 1)
    expect(dots(o.data, p.row, 1, 1)).toBe('R');
    expect(dots(o.data, p.row, 0, 0)).toBe('G');
    expect(dots(o.data, p.row, 2, 1)).toBe('G');
    // no dot touches the block's outer edge
    for (let x = 0; x < p.w; x++) expect(dots(o.data, p.row, x, 0)).not.toBe('R');
    for (let y = 0; y < p.h; y++) expect(dots(o.data, p.row, 0, y)).not.toBe('R');
  });
  it('the stamp lines are right-aligned in their block', () => {
    const o = osdFor(vhs({ stamp: { show: true, date: '1994-12-24', time: '19:42' } }));
    const s = o.stamp!;
    // line 1 "DEC 24 1994" is the widest (66 - 1 dots), line 2 "7:42 PM" ends at the same right edge
    const lastGlyphColumn = (line: number): number => {
      let last = -1;
      for (let y = 1 + line * 8; y < 8 + line * 8; y++) for (let x = 0; x < s.w; x++) if (dots(o.data, s.row, x, y) === 'R') last = Math.max(last, x);
      return last;
    };
    expect(lastGlyphColumn(0)).toBe(s.w - 2);
    expect(lastGlyphColumn(1)).toBe(s.w - 2);
  });
  it('is memoised on its text, empty when nothing is printed', () => {
    expect(osdFor(vhs())).toBe(osdFor(vhs({ wear: 0.9 })));
    const none = osdFor(vhs({ stamp: { ...DEFAULT_CAPTURE.vhs.stamp, show: false } }));
    expect(none.play).toBeNull();
    expect(none.stamp).toBeNull();
    expect(none.data.every((b) => b === 0)).toBe(true);
    expect(screenLookFor(cap('film')).osd).toBe(NO_LOOK.osd);
  });
  it('is rebuilt when the stamp date changes', () => {
    const a = osdFor(vhs());
    const b = osdFor(vhs({ stamp: { show: true, date: '2026-12-21', time: '' } }));
    expect(b.key).not.toBe(a.key);
    expect(Array.from(b.data)).not.toEqual(Array.from(a.data));
  });
});

describe('animation clock and deterministic export', () => {
  it('the look clock is 0 unless the look animates', () => {
    const still = screenLookFor(vhs());
    const live = screenLookFor(vhs({ animate: true }));
    expect(lookTimeFor(still, 99999)).toBe(0);
    expect(lookTimeFor(live, 0)).toBe(0);
    expect(lookTimeFor(live, 2500)).toBeCloseTo(2.5);
    expect(lookTimeFor(live, 3600 * 1000 + 1500)).toBeCloseTo(1.5);
    expect(lookTimeFor(live, Number.NaN)).toBe(0);
  });
  it('only the VHS look animates; the CRT look does not', () => {
    expect(screenLookFor(cap('crt', { vhs: { ...DEFAULT_CAPTURE.vhs, animate: true } })).animate).toBe(false);
  });
  it('the export pass draws with the clock at 0 and the viewport with the look clock (source check)', () => {
    expect(rendererSrc).toContain('this.setLook(p, look, 0, osdTex)');
    expect(rendererSrc).toContain('lookTimeFor(look, performance.now())');
  });
  it('the still tracking bar and jitter seeds are the old constants (time 0 changes nothing)', () => {
    for (const fs of [PRESENT_LOOK_FS, PRESENT_LOOK_VIEW_FS, LOOK_EXPORT_FS]) {
      expect(fs).toContain('fract(0.8 + u_lookTime * 0.025)');
      expect(fs).toContain('lkHash(vec2(n, 7.0 + tk))');
      expect(fs).toContain('floor(u_lookTime * 12.0)');
    }
  });
});

describe('OSD in the look programs', () => {
  it('all three programs read the bitmap through lookTap, once per tap', () => {
    for (const fs of [PRESENT_LOOK_FS, PRESENT_LOOK_VIEW_FS, LOOK_EXPORT_FS]) {
      expect(fs).toContain('vec3 lookTap(vec2 f) { return osdOver(f, lookTapRaw(f)); }');
      expect(fs).toContain('textureLod(u_osdTex');
      expect(fs).toContain('g_lkPx = px;');
    }
  });
});

describe('stamp corner and size (RND-095/096)', () => {
  it('defaults keep the stamp bottom-right at 100 %', () => {
    expect(DEFAULT_CAPTURE.vhs.stampCorner).toBe('bottom-right');
    expect(DEFAULT_CAPTURE.vhs.stampScale).toBe(1);
  });
  it('normalizeCapture validates the corner and clamps the size', () => {
    const n = (v: object) => normalizeCapture({ vhs: v }, DEFAULT_CAPTURE).vhs;
    expect(n({ stampCorner: 'top-left' }).stampCorner).toBe('top-left');
    expect(n({ stampCorner: 'middle' }).stampCorner).toBe('bottom-right');
    expect(n({ stampScale: 9 }).stampScale).toBe(2);
    expect(n({ stampScale: 0.1 }).stampScale).toBe(0.5);
    expect(n({ stampScale: 1.5 }).stampScale).toBe(1.5);
    expect(n({ stampScale: 'big' }).stampScale).toBe(1);
    expect(n({ stampScale: NaN }).stampScale).toBe(1);
  });
  it('osdRect places the block in each corner and scales it', () => {
    const W = 640, H = 480, dot = 3, m = 8 * dot;
    expect(osdRect('bottom-right', 1, W, H, 50, 9)).toEqual({ x: W - m - 150, y: H - m - 27, w: 150, h: 27 });
    expect(osdRect('bottom-left', 1, W, H, 50, 9)).toMatchObject({ x: m, y: H - m - 27 });
    expect(osdRect('top-right', 1, W, H, 50, 9)).toMatchObject({ x: W - m - 150, y: m });
    expect(osdRect('top-left', 1, W, H, 50, 9)).toMatchObject({ x: m, y: m });
    expect(osdRect('bottom-right', 2, W, H, 50, 9)).toMatchObject({ w: 300, h: 54, x: W - m - 300 });
    expect(osdRect('bottom-right', 0.5, W, H, 50, 9).w).toBe(75);
  });
  it('a top-left stamp sits below the PLAY marker', () => {
    const below = osdRect('top-left', 1, 640, 480, 50, 9, 9);
    expect(below.y).toBe(24 + (9 + 2) * 3);
    expect(osdRect('top-right', 1, 640, 480, 50, 9, 9).y).toBe(24);
  });
  it('a narrow card: the stamp is kept inside the frame and a top-right stamp drops below PLAY instead of covering it', () => {
    const W = 360, H = 504, dot = (H * 3) / 480, m = 8 * dot; // a 5 x 7 card
    const big = osdRect('top-right', 2, W, H, 67, 17, 9, 37);
    expect(big.x).toBeGreaterThanOrEqual(m - 1e-9);
    expect(big.x + big.w).toBeLessThanOrEqual(W - m + 1e-9);
    expect(osdRect('top-left', 2, W, H, 67, 17, 9, 37).x + osdRect('top-left', 2, W, H, 67, 17, 9, 37).w).toBeLessThanOrEqual(W - m + 1e-9);
    expect(osdRect('top-right', 1, W, H, 67, 17, 9, 37).y).toBe(m + 11 * dot); // runs into PLAY: below it
    expect(osdRect('top-right', 1, 1000, 480, 67, 17, 9, 37).y).toBe(8 * 3); // wide frame: stays on the top row
  });
  it('on a tall card the stamp is sized by the 4:3 picture a tape holds; on a wide one nothing changes', () => {
    const W = 500, H = 700, was = osdRect('bottom-right', 1, W, H, 67, 9), is = osdRect('bottom-right', -1, W, H, 67, 9);
    expect(is.w / was.w).toBeCloseTo((0.75 * W) / H, 6);
    expect(is.w / W).toBeLessThan(0.33);
    expect(was.w / W).toBeGreaterThan(0.5); // (the control: by the height alone it takes over half the width)
    expect(osdRect('bottom-right', -1, 700, 500, 67, 9)).toEqual(osdRect('bottom-right', 1, 700, 500, 67, 9));
  });
  it('a tape saved before keeps the size it was saved with', () => {
    const load = (vhs: object) => migrateFinish({ mode: 'clean', vignette: 0, grain: 0, showSurface: true }, { mode: 'photo', capture: { ...DEFAULT_CAPTURE, mode: 'vhs', vhs } }).capture!.vhs.stampFit;
    const { stampFit: _new, ...old } = DEFAULT_CAPTURE.vhs;
    expect(load(old)).toBe(false);
    expect(load(DEFAULT_CAPTURE.vhs)).toBe(true);
    expect(DEFAULT_CAPTURE.vhs.stampFit).toBe(true);
  });
  it('the corner codes and the look carry the placement', () => {
    expect(['bottom-right', 'bottom-left', 'top-right', 'top-left'].map((c) => stampCornerCode(c as never))).toEqual([0, 1, 2, 3]);
    expect(screenLookFor(vhs({ stampCorner: 'top-left', stampScale: 2 })).osdPlace).toEqual([3, -2]);
    expect(screenLookFor(vhs()).osdPlace).toEqual([0, -1]);
    expect(screenLookFor(vhs({ stampFit: false })).osdPlace).toEqual([0, 1]);
  });
});

