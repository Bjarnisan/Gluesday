import { describe, expect, it, vi } from 'vitest';
import { cardTearKey, tearCard, type CardSide } from '../../cut/cardTear';
import type { Ring } from '../../geometry/polygon';
import { createProject } from '../../model/factory';
import type { PaperParams } from '../../model/types';
import type { GLKit } from '../../render/glkit';
import { CardTearTex } from '../../render/cardTearTex';
import { cardEdgeAt } from '../cardEdgeAt';
import { cardEdgeField, type CardEdgeField } from '../cardEdgeField';
import { TORN_LINE_BIAS } from '../rasterize';

const W = 700, H = 500, MM = 10;
const tear = (skill = 0.25, whole?: CardSide[]) => tearCard({ whole, widthPx: W, heightPx: H, pxPerMm: MM, skill, seed: 5, paper: { type: 'cardstock', tint: null, printMode: 'photo', halftoneLpi: 150, wrinkle: 0, aging: 0 } as PaperParams });

/** The texel for a card pixel, as render/shaders/cardTear.ts finds it. */
function at(f: CardEdgeField, x: number, y: number, side: 0 | 1 | 2 | 3): number[] {
  const px = x + 0.5, py = y + 0.5, along = side < 2 ? px : py, across = [py, H - py, px, W - px][side];
  const col = Math.floor((along + f.outPx) / f.cell), row = Math.floor((across + f.outPx) / f.cell) + (side * f.height) / 4;
  return Array.from(f.data.subarray((row * f.width + col) * 4, (row * f.width + col) * 4 + 4));
}

/** The real distance to the lines (+ inside), measured to every piece of them. */
function away(rings: readonly Ring[], x: number, y: number): number {
  let best = 1e18, inside = false;
  for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [ax, ay] = r[j], [bx, by] = r[i], dx = bx - ax, dy = by - ay;
    const k = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, (x - ax - k * dx) ** 2 + (y - ay - k * dy) ** 2);
    if (ay > y !== by > y && x < ax + ((y - ay) / dy) * dx) inside = !inside;
  }
  return inside ? Math.sqrt(best) : -Math.sqrt(best);
}

describe('the torn edge of the card for the graphics card', () => {
  it('each of the four strips says how far the two lines are, also round the corners and outside the card', () => {
    const t = tear(), f = cardEdgeField(t), out = f.outPx;
    let seen = 0, strip = 0;
    for (let y = -out + 1; y < H + out; y += 5) for (let x = -out + 1; x < W + out; x += 5) {
      const d = [y, H - 1 - y, x, W - 1 - x], near = Math.min(...d);
      if (near > 6 * MM) continue;
      const line = away(t.rings, x + 0.5, y + 0.5), skin = away(t.front, x + 0.5, y + 0.5);
      for (const side of [0, 1, 2, 3] as const) {
        // (the reader takes the nearest side, and mixes two of them only close to a corner)
        if (d[side] > near + MM) continue;
        const [r, g] = at(f, x, y, side), end = g + TORN_LINE_BIAS;
        if (Math.abs(line) < 15) expect(Math.abs(r - line), `${x},${y} outline, side ${side}`).toBeLessThan(0.12);
        if (line > 0.2 && Math.abs(skin) < 15) expect(Math.abs(end - Math.min(skin, line)), `${x},${y} end of the skin, side ${side}`).toBeLessThan(0.12);
        expect(g).toBeLessThan(-0.5);
        if (r > 0 && end < 0) strip++;
        seen++;
      }
    }
    expect(seen).toBeGreaterThan(3000);
    expect(strip).toBeGreaterThan(100);
  });

  it('a card larger than its picture: far from the tear it is still the front of the paper, not a flap', () => {
    // (3.6 million px of card in 3.2 million texels; a strip gets larger texels beyond 8192 px)
    for (const [w, h, shaped] of [[1500, 2100, true], [2400, 3200, true], [9000, 400, false]] as const) {
      const t = tearCard({ widthPx: w, heightPx: h, pxPerMm: 300 / 25.4, skill: 0.25, seed: 5, paper: { type: 'cardstock', tint: null, printMode: 'photo', halftoneLpi: 150, wrinkle: 0, aging: 0 } as PaperParams });
      const f = cardEdgeField({ ...t, shaped });
      expect(f.cell).toBeGreaterThan(1);
      let most = -Infinity;
      // (all zero: beyond the end of the shorter strips, where nothing is ever read)
      for (let i = 1; i < f.data.length; i += 4) if (f.data[i] || f.data[i - 1]) most = Math.max(most, f.data[i]);
      expect(most, `${w} x ${h}`).toBe(-1);
    }
  });

  for (const shaped of [false, true]) it(`${shaped ? 'as one picture' : 'as four strips'}: read in numbers it says the same, also between the texels`, () => {
    const t = tear(), field = cardEdgeAt({ ...t, shaped, torn: true });
    let seen = 0;
    for (let y = -20.3; y < H + 20; y += 7.1) for (let x = -20.3; x < W + 20; x += 7.1) {
      const line = away(t.rings, x, y), skin = away(t.front, x, y), r = field(0, x, y), end = field(1, x, y) + TORN_LINE_BIAS;
      if (Math.abs(line) < 15) expect(Math.abs(r - line), `${x},${y} outline`).toBeLessThan(0.5);
      if (line > 1 && Math.abs(skin) < 12) (expect(Math.abs(end - Math.min(skin, line)), `${x},${y} end of the skin`).toBeLessThan(0.7), seen++);
      if (line > 40 && skin > 30) expect(end, `${x},${y} far from the tear`).toBeGreaterThan(20);
    }
    expect(seen).toBeGreaterThan(150);
  });

  it('from behind the skin is missing where it is whole in front, and nowhere along a side that is not torn', () => {
    const o = tear(0.25, ['left']), mm = o.pxPerMm, front = cardEdgeAt({ ...o, shaped: false, torn: true }), back = cardEdgeAt({ ...o, behind: true, shaped: false, torn: true });
    let band = 0, none = 0;
    for (let y = 12; y < H - 12; y += 5) for (let x = 0.5; x < W; x += x < 30 || x > W - 60 ? 1 : 40) {
      const r = front(0, x, y), end = front(1, x, y) + TORN_LINE_BIAS, gap = (Math.max(0, r) - end) / mm;
      expect(back(0, x, y)).toBe(front(0, x, y));
      if (end > 20) continue;
      if (gap > 0.35) (expect(back(2, x, y) + front(2, x, y), `${x},${y}`).toBeCloseTo(-1, 1), band++);
      else if (gap < 0.02) (expect(back(2, x, y)).toBeGreaterThan(-0.05), none++);
    }
    expect(band).toBeGreaterThan(200);
    expect(none).toBeGreaterThan(200);
  });

  it('is made once per card; while a slider is dragged the old one stays until the hand rests', async () => {
    vi.useFakeTimers();
    try {
      let made = 0;
      const gl = new Proxy({}, { get: (_t, k) => (k === 'isContextLost' ? () => false : k === 'deleteTexture' ? () => {} : 1) });
      const tex = new CardTearTex({ gl, colorBufferFloat: true, texture: () => ({ n: ++made }) } as unknown as GLKit);
      const p = createProject({ dpi: 60 });
      expect(tex.of(p)).toBeNull();
      p.background = { ...p.background, edge: 'torn' };
      const first = tex.of(p, true);
      expect(first!.tear.key).toBe(cardTearKey(p));
      expect(tex.of({ ...p }, true)).toBe(first);
      expect(made).toBe(1);
      const drag = (skill: number) => ({ ...p, pieceDefaults: { skill } });
      for (const s of [0.1, 0.2, 0.3]) expect(tex.of(drag(s), true)).toBe(first);
      const wait = tex.wait!;
      await vi.advanceTimersByTimeAsync(400);
      await wait;
      expect(made).toBe(2);
      expect(tex.wait).toBeNull();
      expect(tex.of(drag(0.3), true)!.tear.key).toBe(cardTearKey(drag(0.3)));
      // a file never gets the old one
      expect(tex.of(drag(0.9))!.tear.key).toBe(cardTearKey(drag(0.9)));
      expect(made).toBe(3);
    } finally {
      vi.useRealTimers();
    }
  });
});
