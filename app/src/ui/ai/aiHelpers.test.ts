import { describe, expect, it } from 'vitest';
import { CROP_MARGIN_MIN_PX, maskBox, subjectCrop } from './genCrop';
import { STYLE_MODS, buildPrompt } from './prompts';

describe('generated picture crop', () => {
  it('crops a small subject to its box plus a margin, clamped to the picture', () => {
    // subject 300 x 400 in the middle of a 1024² picture (coverage ~0.11)
    const c = subjectCrop([362, 312, 662, 712], 1024, 1024)!;
    const m = Math.max(CROP_MARGIN_MIN_PX, Math.round(0.12 * 400));
    expect(c).toEqual({ x: 362 - m, y: 312 - m, w: 300 + 2 * m, h: 400 + 2 * m });
    // near the edge: clamped
    const e = subjectCrop([0, 10, 200, 300], 1024, 1024)!;
    expect(e.x).toBe(0);
    expect(e.y).toBe(0);
  });

  it('does not crop when the subject already fills the picture or there is none', () => {
    expect(subjectCrop([20, 20, 1000, 1000], 1024, 1024)).toBeNull();
    expect(subjectCrop(null, 1024, 1024)).toBeNull();
    expect(subjectCrop([10, 10, 10, 50], 1024, 1024)).toBeNull();
  });

  it('maskBox finds the box in single-channel and RGBA data', () => {
    const W = 50, H = 40;
    const a = new Uint8Array(W * H);
    a[12 * W + 7] = 200;
    a[30 * W + 41] = 255;
    a[5 * W + 5] = 10; // below threshold
    expect(maskBox(a, W, H)).toEqual([7, 12, 42, 31]);
    const rgba = new Uint8ClampedArray(W * H * 4);
    rgba[(20 * W + 3) * 4] = 255;
    expect(maskBox(rgba, W, H, 16, 4, 0)).toEqual([3, 20, 4, 21]);
    expect(maskBox(new Uint8Array(W * H), W, H)).toBeNull();
  });
});

describe('generator prompt parts', () => {
  it('sends subject / style / extra separately and the joined prompt for old helpers', () => {
    const b = buildPrompt('a happy snowman', 'cartoon', true);
    const cartoon = STYLE_MODS.find((s) => s.id === 'cartoon')!;
    expect(b.subject).toBe('a happy snowman');
    expect(b.style).toBe(cartoon.phrase);
    // nothing seasonal is added: Gluesday is not Christmas-only (Tdialogs-4)
    expect(b.extra).toBe('');
    expect(b.prompt).toBe(`a happy snowman, ${cartoon.phrase}`);
  });

  it('uses a style cut-out phrase only for cut-outs', () => {
    const st = STYLE_MODS.find((s) => s.cutoutPhrase);
    if (!st) return;
    expect(buildPrompt('a robin', st.id, true).style).toBe(st.cutoutPhrase);
    expect(buildPrompt('a robin', st.id, false).style).toBe(st.phrase);
  });

  it('never adds "christmas" by itself', () => {
    expect(buildPrompt('santa claus', 'none', true).extra).toBe('');
    expect(buildPrompt('a birthday cake', 'vintage', false).prompt).not.toMatch(/christmas/i);
  });
});
