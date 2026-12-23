/** Tiles that make a surface read as paper (or a desk): fibre relief for the det map, a mottle for the colour. */
import type { Ctx } from './layers';
import { rng, tileNoise, range } from './math';

const TILE = 256;

function tileCanvas(): [OffscreenCanvas, Ctx] {
  const cv = new OffscreenCanvas(TILE, TILE);
  return [cv, cv.getContext('2d') as Ctx];
}

/** Draws fn at the 9 wrapped positions, so strokes cross the tile's border seamlessly. */
function wrapped(c: Ctx, fn: () => void): void {
  for (const dx of [-TILE, 0, TILE])
    for (const dy of [-TILE, 0, TILE]) {
      c.save();
      c.translate(dx, dy);
      fn();
      c.restore();
    }
}

export interface FibreLook {
  seed: number;
  /** Strength of the cloudy relief, 0..1 of the detail range. */
  cloud: number;
  /** Number of fibres in a tile and their strength. */
  fibres: number;
  fibreStrength: number;
  /** Fibre length in texels. */
  fibreLength?: number;
}

/** Grey relief around 128 (flat): clouds of pulp and single fibres lying on top. */
export function fibreTile(look: FibreLook): OffscreenCanvas {
  const [cv, c] = tileCanvas();
  const n = tileNoise(look.seed, TILE, 6, 4), fine = tileNoise(look.seed + 1, TILE, 48, 2);
  const img = c.createImageData(TILE, TILE);
  for (let i = 0; i < TILE * TILE; i++) {
    const v = 128 + ((n[i] - 0.5) * 0.8 + (fine[i] - 0.5) * 0.6) * 255 * look.cloud;
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
    img.data[i * 4 + 3] = 255;
  }
  c.putImageData(img, 0, 0);
  const r = rng(look.seed + 2), len = look.fibreLength ?? 22;
  for (let k = 0; k < look.fibres; k++) {
    const x = r() * TILE, y = r() * TILE, a = r() * Math.PI * 2, l = len * (0.4 + r()), bend = (r() - 0.5) * 0.8;
    const up = r() < 0.75;
    const g = up ? 128 + 127 * look.fibreStrength * range(r, 0.4, 1) : 128 - 90 * look.fibreStrength * range(r, 0.3, 1);
    wrapped(c, () => {
      c.beginPath();
      c.moveTo(x, y);
      c.quadraticCurveTo(x + Math.cos(a + bend) * l * 0.5, y + Math.sin(a + bend) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l);
      c.strokeStyle = `rgba(${g},${g},${g},0.55)`;
      c.lineWidth = range(r, 0.6, 1.3);
      c.stroke();
    });
  }
  return cv;
}

/** Colour mottle: the base colour, a little lighter and darker in clouds, with optional flecks (inclusions). */
export function mottleTile(seed: number, rgb: [number, number, number], amount: number, flecks?: { count: number; colours: string[]; size: [number, number] }): OffscreenCanvas {
  const [cv, c] = tileCanvas();
  const n = tileNoise(seed, TILE, 5, 4);
  const img = c.createImageData(TILE, TILE);
  for (let i = 0; i < TILE * TILE; i++) {
    const k = 1 + (n[i] - 0.5) * amount;
    img.data[i * 4] = rgb[0] * k;
    img.data[i * 4 + 1] = rgb[1] * k;
    img.data[i * 4 + 2] = rgb[2] * k;
    img.data[i * 4 + 3] = 255;
  }
  c.putImageData(img, 0, 0);
  if (flecks) {
    const r = rng(seed + 9);
    for (let k = 0; k < flecks.count; k++) {
      const x = r() * TILE, y = r() * TILE, s = range(r, flecks.size[0], flecks.size[1]), a = r() * Math.PI, col = flecks.colours[Math.floor(r() * flecks.colours.length)];
      wrapped(c, () => {
        c.save();
        c.translate(x, y);
        c.rotate(a);
        c.globalAlpha = range(r, 0.35, 0.8);
        c.fillStyle = col;
        c.beginPath();
        c.ellipse(0, 0, s, s * range(r, 0.15, 0.5), 0, 0, Math.PI * 2);
        c.fill();
        c.restore();
      });
    }
  }
  return cv;
}

/** A pattern from a tile, `mmPerTexel` mm per texel in whatever space it is used in. */
export function patternOf(ctx: Ctx, tile: OffscreenCanvas, mmPerTexel: number, rotate = 0): CanvasPattern {
  const p = ctx.createPattern(tile, 'repeat');
  if (!p) throw new Error('no pattern');
  p.setTransform(new DOMMatrix().rotate(rotate).scale(mmPerTexel));
  return p;
}

/** Wood: fine grain along x, as colour (`relief` false) or as grey relief around 128 (`relief` true). */
export function woodTile(seed: number, rgb: [number, number, number], relief: boolean): OffscreenCanvas {
  const [cv, c] = tileCanvas();
  const warp = tileNoise(seed, TILE, 2, 3), streaks = tileNoise(seed + 1, TILE, 128, 1), pores = tileNoise(seed + 3, TILE, 64, 2);
  const img = c.createImageData(TILE, TILE);
  for (let y = 0; y < TILE; y++)
    for (let x = 0; x < TILE; x++) {
      const i = y * TILE + x;
      // growth rings: 26 bands a tile (so it still wraps), bent only gently
      const ring = Math.sin(((y / TILE) * 26 + warp[i] * 0.7) * Math.PI * 2);
      const late = Math.pow(0.5 + 0.5 * ring, 4);
      // long fibres: the fine noise stretched 16 times along the grain
      const streak = streaks[y * TILE + ((x >> 4) % TILE)] - 0.5;
      const pore = pores[i] < 0.22 ? 1 : 0;
      if (relief) {
        const v = 128 + (late * 0.35 + streak * 0.5 - pore * 0.4) * 40;
        img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
      } else {
        const k = 1 - late * 0.22 + streak * 0.14 - pore * 0.06;
        img.data[i * 4] = rgb[0] * k;
        img.data[i * 4 + 1] = rgb[1] * k;
        img.data[i * 4 + 2] = rgb[2] * (k - late * 0.05);
      }
      img.data[i * 4 + 3] = 255;
    }
  c.putImageData(img, 0, 0);
  return cv;
}

/** A coir door mat: short stiff bristles every way, as colour or as grey relief (the same bristles in both). */
export function coirTile(seed: number, relief: boolean): OffscreenCanvas {
  const [cv, c] = tileCanvas();
  c.fillStyle = relief ? 'rgb(80,80,80)' : 'rgb(120,84,44)';
  c.fillRect(0, 0, TILE, TILE);
  const r = rng(seed);
  for (let k = 0; k < 2600; k++) {
    const x = r() * TILE, y = r() * TILE, a = r() * Math.PI * 2, l = range(r, 6, 16), up = r();
    const shade = range(r, 0.8, 1.1);
    const col = relief ? `rgb(${Math.round(100 + up * 120)},${Math.round(100 + up * 120)},${Math.round(100 + up * 120)})` : `rgb(${Math.round(178 * shade)},${Math.round(124 * shade)},${Math.round(66 * shade)})`;
    const w = range(r, 1.3, 2.3);
    wrapped(c, () => {
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      c.strokeStyle = col;
      c.lineWidth = w;
      c.stroke();
    });
  }
  return cv;
}
