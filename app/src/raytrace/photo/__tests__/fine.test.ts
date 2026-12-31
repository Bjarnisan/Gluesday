import { describe, expect, it } from 'vitest';
import type { PixelImage } from '../../../engine/renderModes';
import type { RtCamera, RtScene } from '../../scene';
import type { RayTracer } from '../../tracer';
import { partOf } from '../camera';
import { AROUND, boxOf, FINER, FIRST_SAMPLES, HALO, handy, MOST, partsOf, putInto, shrinkInto, SOFT, TABLE_SHARE, takeInParts, twoParts, workOf } from '../fine';
import { AUX_BYTES, pictureFits } from '../../fit';
import { PHOTO_PRESENT_WGSL } from '../wgsl';

const image = (width: number, height: number, of: (x: number, y: number) => number): PixelImage => {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set([of(x, y), 0, 0, 255], 4 * (y * width + x));
  return { width, height, data };
};
const CAMERA: RtCamera = { eye: [0, 0, 100], forward: [0, 0, -1], right: [0.3, 0, 0], down: [0, 0.4, 0] };

describe('the very best photo, cut into parts', () => {
  it('every dot is in just one part, with enough round it for the noise filter', () => {
    for (const [W, H] of [[6000, 8000], [8000, 6000], [8000, 8000], [5657, 8000]]) {
      const parts = partsOf(W, H, 300, [W * 0.2, H * 0.2, W * 0.7, H * 0.7]);
      expect(parts.reduce((n, p) => n + p.use.width * p.use.height, 0)).toBe(W * H);
      for (const p of parts) {
        expect([p.width, p.height]).toEqual([parts[0].width, parts[0].height]);
        expect(Math.max(p.width, p.height)).toBeLessThanOrEqual(MOST);
        for (const [a, b, size, all] of [[p.x, p.use.x, p.use.width, p.width], [p.y, p.use.y, p.use.height, p.height]]) {
          const most = a === p.x && all === p.width ? W : H;
          expect(b - a >= AROUND || a === 0).toBe(true);
          expect(a + all - (b + size) >= AROUND || a + all === most).toBe(true);
        }
      }
    }
  });
  it('needs less memory at a time than the whole of a good picture (80 bytes a dot, the filter included)', () => {
    for (const p of partsOf(6000, 8000, 300, [0, 0, 6000, 8000])) expect(p.width * p.height).toBeLessThan(3000 * 2250);
    expect(MOST * MOST * 80).toBeLessThan(512 * 2 ** 20);
  });
  it('takes no more light when the card fills the picture', () => {
    const all = partsOf(6000, 8000, 160, [0, 0, 6000, 8000]), some = partsOf(6000, 8000, 160, [500, 2500, 5500, 7500]);
    expect(all.every((p) => p.samples === 120)).toBe(true);
    expect(some.some((p) => p.samples === 160)).toBe(true);
    expect(workOf({ width: 0, height: 0 }, all)).toBeLessThan(1.1 * workOf({ width: 0, height: 0 }, some));
  });
  it('begins in the middle of the card and looks less at bare table', () => {
    const parts = partsOf(6000, 8000, 300, [2500, 3000, 3500, 5000]);
    expect(parts[0].use.x).toBeLessThanOrEqual(3000);
    expect(parts[0].use.x + parts[0].use.width).toBeGreaterThanOrEqual(3000);
    expect(parts[0].samples).toBe(300);
    expect(parts.at(-1)!.samples).toBe(Math.round(300 * TABLE_SHARE));
    expect(parts.findIndex((p) => p.samples < 300)).toBeGreaterThan(parts.findLastIndex((p) => p.samples === 300));
  });
  it('finds the card in the picture, and takes all of it when a corner is behind the camera', () => {
    expect(boxOf([[-15, 20, 0], [30, -40, 0]], CAMERA, 1000, 2000).map((v) => Math.round(v))).toEqual([250, 0, 1000, 1500]);
    expect(boxOf([[0, 0, 0], [0, 0, 200]], CAMERA, 1000, 2000)).toEqual([0, 0, 1000, 2000]);
  });
  it('a part is seen by the camera just as it is in the whole', () => {
    const p = { x: 600, y: 200, width: 100, height: 300 }, c = partOf(CAMERA, 1000, 2000, p);
    const way = (cam: RtCamera, u: number, v: number): number[] => cam.forward.map((f, k) => f + cam.right[k] * u + cam.down[k] * v);
    way(c, -1, -1).forEach((v, k) => expect(v).toBeCloseTo(way(CAMERA, 0.2, -0.8)[k], 9));
    way(c, 1, 1).forEach((v, k) => expect(v).toBeCloseTo(way(CAMERA, 0.4, -0.5)[k], 9));
  });
});

describe('the noise of a part', () => {
  it('goes by the place in the whole picture, or its clouds would begin again in every part', () => {
    expect(PHOTO_PRESENT_WGSL).toContain('place = p.xy + V0.whole.zw');
    for (const call of PHOTO_PRESENT_WGSL.match(/= .*spots\([^;]*;/g)!) expect(call).not.toContain('p.xy');
    expect(PHOTO_PRESENT_WGSL).not.toMatch(/grain\(at |grain\(at\)|dither\(q\) \/ 255/);
  });
});

describe('putting it together', () => {
  it('leaves out what was only there for the filter', () => {
    const whole = image(8, 6, () => 0), p = { x: 2, y: 1, width: 5, height: 4, use: { x: 3, y: 2, width: 2, height: 2 }, samples: 1, cost: 1 };
    putInto(whole, p, image(5, 4, (x, y) => 10 * y + x + 1));
    expect([...whole.data].filter((v, i) => i % 4 === 0 && v)).toEqual([12, 13, 22, 23]);
    expect(whole.data[4 * (2 * 8 + 3)]).toBe(12);
  });
  it('the small picture is the mean of the large one', () => {
    const large = image(8, 8, (x) => 10 * x), small = image(2, 2, () => 7);
    shrinkInto(small, large, { x: 4, y: 0, width: 4, height: 8 });
    expect([small.data[0], small.data[4]]).toEqual([7, 55]);
    expect(handy(large)).toBe(large);
    const big = handy(image(3200, 40, (x) => (x % 2 ? 100 : 50)));
    expect([big.width, big.height, big.data[0], big.data[4 * 1599]]).toEqual([1600, 20, 75, 75]);
  });
});

/** Paints every dot by where it is in the whole picture. */
class Fake {
  samples = 0;
  finish: readonly number[] = [1, 1, 0.4, 0.1];
  whole: readonly number[] | null = null;
  black = 0;
  deep = true;
  speed = 1000;
  lost = false;
  seen: { whole: readonly number[] | null; samples: number; soft: number; halo: number; fine: boolean }[] = [];
  soft = 1;
  fine = false;
  constructor(public width: number, public height: number) {}
  setView(_: unknown, w: number, h: number): void {
    [this.width, this.height, this.samples] = [w, h, 0];
  }
  async step(_: number, most: number): Promise<void> {
    this.samples = Math.min(most, this.samples + 64);
  }
  async readPixels(): Promise<Uint8Array> {
    this.seen.push({ whole: this.whole, samples: this.samples, soft: this.soft, halo: this.finish[1], fine: this.fine });
    const [x0, y0] = this.whole ? [this.whole[2], this.whole[3]] : [0, 0], k = this.whole ? 1 : FINER;
    return image(this.width, this.height, (x, y) => ((x0 + x * k) >> 3) + ((y0 + y * k) >> 3)).data;
  }
}
const setUp = () => {
  const width = 800, height = 1000, first = { width: width / FINER, height: height / FINER }, parts = partsOf(width, height, 100, [200, 200, 600, 900], 500), t = new Fake(first.width, first.height);
  return { t, first, parts, take: (on: Parameters<typeof takeInParts>[2]) => takeInParts(t as unknown as RayTracer, { width, height, camera: CAMERA, view: { x: 0, y: 0, width: 1, height: 1 } as RtScene['view'], first, parts, corner: 0.1, soft: SOFT }, on, () => Promise.reject(new Error('lost'))) };
};

describe('taking it', () => {
  it('a quick picture of all of it first, then every part, and no seam', async () => {
    const { t, take, parts, first } = setUp(), shares: number[] = [];
    let looks = 0;
    const px = await take({ progress: (p) => void shares.push(p.samples / p.of), look: () => void looks++ });
    expect([px.width, px.height]).toEqual([800, 1000]);
    for (const [x, y] of [[0, 0], [399, 500], [400, 501], [799, 999], [123, 877]]) expect(px.data[4 * (y * 800 + x)]).toBe((x >> 3) + (y >> 3));
    expect(looks).toBeGreaterThan(parts.length);
    expect(shares.every((s, i) => !i || s >= shares[i - 1])).toBe(true);
    expect(shares.at(-1)).toBeCloseTo(1, 9);
    expect(workOf(first, [])).toBe(first.width * first.height * FIRST_SAMPLES);
    const fine = t.seen.filter((s) => s.whole);
    expect(fine.map((s) => s.whole!.slice(2))).toEqual(parts.map((p) => [p.x, p.y]));
    // (its sharpening is taken down once, not once for every part)
    for (const s of fine) expect([s.fine, s.soft, s.halo]).toEqual([true, SOFT, HALO]);
    expect(t.seen.filter((s) => !s.whole).every((s) => !s.fine)).toBe(true);
  });
  it('stopped in the middle it is the quick picture, and given up it is none', async () => {
    const { take, first } = setUp();
    let looks = 0;
    const px = await take({ enough: () => looks > 5, look: () => void looks++ });
    expect([px.width, px.height]).toEqual([first.width, first.height]);
    const stop = new AbortController();
    await expect(setUp().take({ signal: stop.signal, progress: (p) => p.samples / p.of > 0.5 && stop.abort() })).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('a picture too large for one binding (Good, square, on a graphics card of 256 MB)', () => {
  it('is only then in parts: two halves, each with what the filter needs around it, every dot used once and with all its samples', () => {
    const card = { binding: 268435456, buffers: 16 };
    expect(pictureFits(3000, 2250, card)).toBe(true);
    expect(pictureFits(3000, 3000, card)).toBe(false);
    expect(pictureFits(3000, 3000, { binding: 1 << 30, buffers: 8 })).toBe(true);
    for (const [w, h] of [[3000, 3000], [2900, 3000], [3000, 2900], [801, 1203]]) {
      const parts = twoParts(w, h, 600), used = new Uint8Array(w * h);
      expect(parts).toHaveLength(2);
      for (const p of parts) {
        expect([p.samples, p.cost]).toEqual([600, 1]);
        expect(p.x >= 0 && p.y >= 0 && p.x + p.width <= w && p.y + p.height <= h).toBe(true);
        expect(p.use.x - p.x === 0 || p.use.x - p.x >= AROUND).toBe(true);
        expect(p.use.y - p.y === 0 || p.use.y - p.y >= AROUND).toBe(true);
        expect(p.x + p.width - (p.use.x + p.use.width) === 0 || p.x + p.width - (p.use.x + p.use.width) >= AROUND).toBe(true);
        expect(p.y + p.height - (p.use.y + p.use.height) === 0 || p.y + p.height - (p.use.y + p.use.height) >= AROUND).toBe(true);
        for (let y = p.use.y; y < p.use.y + p.use.height; y++) for (let x = p.use.x; x < p.use.x + p.use.width; x++) used[y * w + x]++;
      }
      expect(used.every((n) => n === 1)).toBe(true);
      if (w === 3000 && h === 3000) for (const p of parts) expect(p.width * p.height * AUX_BYTES).toBeLessThanOrEqual(card.binding);
    }
  });

  it('its halves look as the whole would: not finer, the halo and the lens as they are, and no seam', async () => {
    const width = 600, height = 640, first = { width: width / FINER, height: height / FINER }, t = new Fake(first.width, first.height);
    t.fine = false;
    const parts = twoParts(width, height, 100);
    const px = await takeInParts(t as unknown as RayTracer, { width, height, camera: CAMERA, view: { x: 0, y: 0, width: 1, height: 1 } as RtScene['view'], first, parts, corner: 0.1, soft: 2.5, same: true }, {}, () => Promise.reject(new Error('lost')));
    for (const [x, y] of [[0, 0], [300, 319], [300, 320], [599, 639], [17, 401]]) expect(px.data[4 * (y * width + x)]).toBe((x >> 3) + (y >> 3));
    const halves = t.seen.filter((s) => s.whole);
    expect(halves).toHaveLength(2);
    for (const s of halves) expect([s.fine, s.soft, s.halo, s.samples]).toEqual([false, 2.5, 1, 100]);
  });
});
