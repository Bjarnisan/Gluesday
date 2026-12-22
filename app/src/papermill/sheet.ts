/**
 * EXPERIMENT (paper mill): the sheet pulled from the tub, as maps: colour, height (mm), thickness (1 = a good sheet)
 * and the deckle outline. The fibres settle where they float, so the sheet is thin where the tub was thin; an unsteady
 * hand (low skill) makes lumps, holes and thick corners; God-like is perfectly even.
 */
import { seeded, area, SOAK, mixPulp, type Flake, type Pt, type RGB, type Tub } from './pulp';

export interface Sheet {
  /** Size in mm and pixels per mm of the maps. */
  w: number;
  h: number;
  res: number;
  colour: HTMLCanvasElement;
  /** RGBA of `colour`, for the pipeline. */
  pixels: Uint8ClampedArray;
  height: Float32Array;
  thick: Float32Array;
  ground: RGB;
  /** The deckle edge, mm from the sheet's top left. */
  outline: Pt[];
  /** Fragments that survived, mm. */
  flecks: { x: number; y: number; r: number; keep?: string; colour: RGB }[];
  holeRings?: Pt[][];
}

/** The pictures flakes carry, and their pixels per mm. */
export interface Textures {
  list: CanvasImageSource[];
  res: number;
}

export function valueNoise(seed: number): (x: number, y: number) => number {
  const r = seeded(seed);
  const t = new Float32Array(65536);
  for (let i = 0; i < t.length; i++) t[i] = r();
  const at = (x: number, y: number): number => t[((y & 255) << 8) | (x & 255)];
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    let fx = x - xi, fy = y - yi;
    fx *= fx * (3 - 2 * fx);
    fy *= fy * (3 - 2 * fy);
    const a = at(xi, yi), b = at(xi + 1, yi), c = at(xi, yi + 1), d = at(xi + 1, yi + 1);
    return a + (b - a) * fx + (c - a + (a - b - c + d) * fx) * fy;
  };
}

/**
 * Relative thickness at a point of the frame. `tub` is the fibre density found there (1 = mean). skill 1: exactly even.
 */
export function thickness(skill: number, x: number, y: number, w: number, h: number, tub: number, n: (x: number, y: number) => number): number {
  const bad = 1 - Math.min(1, Math.max(0, skill));
  if (bad === 0) return 1;
  const lumps = (n((x + y * 0.6) / 27, (y - x * 0.6) / 27) - 0.5) * 1.15 + (n((x - y * 1.7) / 17 + 40, (y + x * 1.7) / 17) - 0.5) * 0.55 + (n((x + y) / 4, (y - x * 0.7) / 4 + 90) - 0.5) * 0.35;
  // the frame lifted askew: one side heavy, the far one starved; pulp heaps in two corners
  const tilt = (x / w - 0.5) * 0.8 - (y / h - 0.5) * 0.45;
  const corner = Math.exp(-((x - w) ** 2 + (y - h) ** 2) / 900) * 1.3 + Math.exp(-(x ** 2 + (y - h) ** 2) / 500) * 0.7;
  return Math.max(0, 1 + bad * (lumps * 1.5 + tilt + corner) + bad * (tub - 1) * 0.6);
}

/** A torn, soaked rim: the outline in short steps, each a little in or out. */
export function soaked(ring: readonly Pt[], r: () => number, step = 0.7, amp = 0.55): Pt[] {
  return ring.flatMap((p, i) => {
    const q = ring[(i + 1) % ring.length];
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    const n = Math.max(1, Math.round(len / step));
    const a = Math.min(amp, len * 0.16);
    return Array.from({ length: n }, (_, k) => {
      const off = (r() - 0.5) * a * (k ? 2 : 1);
      return [p[0] + ((q[0] - p[0]) * k) / n - ((q[1] - p[1]) / len) * off, p[1] + ((q[1] - p[1]) * k) / n + ((q[0] - p[0]) / len) * off] as Pt;
    });
  });
}

export function makeSheet(tub: Tub, tex: Textures, o: { skill: number; seed?: number; w?: number; h?: number; res?: number; x?: number; y?: number; flecks?: number }): Sheet {
  const w = o.w ?? 150, h = o.h ?? 106, res = o.res ?? 10, seed = o.seed ?? 5;
  const left = o.x ?? (tub.w - w) / 2, top = o.y ?? (tub.h - h) / 2;
  const W = Math.round(w * res), H = Math.round(h * res);
  const rnd = seeded(seed);
  const n = valueNoise(seed + 1), n2 = valueNoise(seed + 2);
  const bad = 1 - o.skill;

  // where the fibres floated: a coarse count under the frame
  const GX = 15, GY = 11;
  const count = new Float32Array(GX * GY);
  for (const p of tub.fibres) {
    const gx = Math.floor(((p.x - left) / w) * GX), gy = Math.floor(((p.y - top) / h) * GY);
    if (gx >= 0 && gy >= 0 && gx < GX && gy < GY) count[gy * GX + gx]++;
  }
  const mean = count.reduce((a, b) => a + b, 0) / count.length || 1;
  const density = (x: number, y: number): number => {
    const fx = Math.min(GX - 1.001, Math.max(0, (x / w) * GX - 0.5)), fy = Math.min(GY - 1.001, Math.max(0, (y / h) * GY - 0.5));
    const i = Math.floor(fx) + Math.floor(fy) * GX, a = fx % 1, b = fy % 1;
    const v = (count[i] * (1 - a) + count[i + 1] * a) * (1 - b) + (count[i + GX] * (1 - a) + count[i + GX + 1] * a) * b;
    return Math.min(1.8, v / mean);
  };

  const ground = tub.dye();
  const colour = document.createElement('canvas');
  colour.width = W;
  colour.height = H;
  const g = colour.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = `rgb(${ground})`;
  g.fillRect(0, 0, W, H);
  const relief = document.createElement('canvas');
  relief.width = W;
  relief.height = H;
  const r = relief.getContext('2d', { willReadFrequently: true })!;
  r.fillStyle = '#000';
  r.fillRect(0, 0, W, H);
  g.scale(res, res);
  r.scale(res, res);
  g.lineCap = r.lineCap = 'round';

  // clouds of slightly different pulp
  const colours: RGB[] = tub.fibres.length ? tub.fibres.map((f) => f.colour) : [ground];
  const pick = (): RGB => colours[Math.floor(rnd() * colours.length)];
  for (let i = 0; i < 260; i++) {
    const x = rnd() * w, y = rnd() * h, rad = 3 + rnd() * 10;
    const c = mixPulp([{ colour: ground, mass: 5 }, { colour: pick(), mass: 1 }]);
    const grad = g.createRadialGradient(x, y, 0, x, y, rad);
    grad.addColorStop(0, `rgba(${c},0.34)`);
    grad.addColorStop(1, `rgba(${c},0)`);
    g.fillStyle = grad;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }

  const hair = (x: number, y: number, a: number, len: number, width: number, style: string, ctx = g): void => {
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x, y);
    const bend = (rnd() - 0.5) * len * 0.7;
    ctx.quadraticCurveTo(x + Math.cos(a) * len * 0.5 - Math.sin(a) * bend, y + Math.sin(a) * len * 0.5 + Math.cos(a) * bend, x + Math.cos(a) * len, y + Math.sin(a) * len);
    ctx.stroke();
  };

  const flecks: Sheet['flecks'] = [];
  const drawFlake = (f: Flake, x: number, y: number, a: number, scale: number, alpha: number, raise: number): void => {
    const path = new Path2D();
    soaked(f.ring.map(([px, py]) => [px * scale, py * scale] as Pt), rnd).forEach(([px, py], i) => (i ? path.lineTo(px, py) : path.moveTo(px, py)));
    path.closePath();
    for (const [ctx, isRelief] of [[g, false], [r, true]] as const) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(a);
      if (isRelief) {
        ctx.globalAlpha = raise * alpha;
        ctx.fillStyle = '#fff';
        ctx.fill(path);
      } else {
        ctx.globalAlpha = alpha;
        ctx.clip(path);
        const img = tex.list[f.tex] as HTMLCanvasElement;
        ctx.fillStyle = `rgb(${f.colour})`;
        ctx.fill(path);
        ctx.drawImage(img, -(f.u * scale + 0), -(f.v * scale), (img.width / tex.res) * scale, (img.height / tex.res) * scale);
      }
      ctx.restore();
    }
    // wet fibres of the ground felt over the fragment's rim
    for (let i = 0; i < f.ring.length * 2; i++) {
      const k = Math.floor(rnd() * f.ring.length), p = f.ring[k], q = f.ring[(k + 1) % f.ring.length], t = rnd();
      const px = (p[0] + (q[0] - p[0]) * t) * scale, py = (p[1] + (q[1] - p[1]) * t) * scale;
      const c = Math.cos(a), s = Math.sin(a);
      hair(x + px * c - py * s, y + px * s + py * c, rnd() * 6.3, 0.3 + rnd() * 0.8, 0.07 + rnd() * 0.08, rnd() < 0.65 ? `rgba(${ground},0.75)` : `rgba(${f.colour},0.55)`);
    }
  };

  // felted short fibres: lighter and darker than the ground, many
  const count1 = Math.round(w * h * 2.6);
  for (let i = 0; i < count1; i++) {
    const c = rnd() < 0.82 ? mixPulp([{ colour: ground, mass: 2 }, { colour: pick(), mass: 1 }]) : rnd() < 0.55 ? ([238, 233, 220] as RGB) : ([70, 58, 48] as RGB);
    hair(rnd() * w, rnd() * h, rnd() * 6.3, 0.3 + rnd() * 1.5, 0.06 + rnd() * 0.12, `rgba(${c},${0.1 + rnd() ** 2 * 0.42})`);
  }

  // confetti: the small bits that did not dissolve, some deep in the sheet, some on top
  const solid = tub.flakes.filter((f) => SOAK[f.kind].tough !== Infinity && !f.keep && f.ring.length > 2);
  const bits = o.flecks ?? 460;
  for (let i = 0; i < bits && solid.length; i++) {
    const f = solid[Math.floor(rnd() * solid.length)];
    const want = 0.4 + rnd() ** 3 * 3.4; // mm across
    const scale = Math.min(1, want / Math.sqrt(area(f.ring) || 1));
    const x = rnd() * w, y = rnd() * h;
    const deep = rnd() < 0.45;
    drawFlake(f, x, y, rnd() * 6.3, scale, deep ? 0.22 + rnd() * 0.25 : 0.9, deep ? 0.15 : 0.5);
    if (!deep) flecks.push({ x, y, r: want / 2, colour: f.colour });
  }
  // the fragments that stayed whole
  for (const f of tub.flakes) {
    if (!f.keep) continue;
    let x = f.x - left, y = f.y - top;
    // one that floated outside the frame is still in the sheet, folded back in from its side
    x = 14 + ((((x - 14) % (w - 28)) + (w - 28)) % (w - 28));
    y = 14 + ((((y - 14) % (h - 28)) + (h - 28)) % (h - 28));
    const size = Math.sqrt(area(f.ring));
    const scale = Math.min(1, (f.keep === 'letter' ? 20 : 7) / (size || 1));
    drawFlake(f, x, y, f.keep === 'letter' ? -0.25 : f.a, scale, 0.96, 0.7);
    flecks.push({ x, y, r: (size * scale) / 2, keep: f.keep, colour: f.colour });
  }
  // long fibres and yarn ends
  const yarns = tub.flakes.filter((f) => f.kind === 'yarn');
  for (let i = 0; i < 90; i++) {
    const c = rnd() < 0.5 ? ([96, 78, 60] as RGB) : rnd() < 0.5 ? ([250, 246, 236] as RGB) : pick();
    hair(rnd() * w, rnd() * h, rnd() * 6.3, 4 + rnd() * 11, 0.1 + rnd() * 0.13, `rgba(${c},${0.3 + rnd() * 0.4})`);
  }
  yarns.forEach((f) => {
    for (let i = 0; i < 2; i++) {
      let x = rnd() * w, y = rnd() * h, a = rnd() * 6.3;
      const curl = (rnd() - 0.5) * 0.5;
      let buried = rnd();
      for (let k = 0; k < 16 + rnd() * 18; k++) {
        a += curl * 0.3 + (rnd() - 0.5) * 0.55;
        const nx = x + Math.cos(a) * 0.65, ny = y + Math.sin(a) * 0.65;
        buried += (rnd() - 0.5) * 0.22;
        const up = Math.min(1, Math.max(0.12, buried * 1.4));
        for (const [ctx, style, width] of [[g, `rgba(${f.colour},${up * 0.9})`, 0.22 + rnd() * 0.16], [r, `rgba(255,255,255,${up * 0.55})`, 0.4]] as const) {
          ctx.strokeStyle = style;
          ctx.lineWidth = width;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(nx, ny);
          ctx.stroke();
        }
        if (rnd() < 0.55) hair(x, y, a + (rnd() < 0.5 ? 1 : -1) * (0.4 + rnd()), 0.4 + rnd() * 1.1, 0.07, `rgba(${f.colour},${up * 0.55})`);
        x = nx;
        y = ny;
      }
    }
  });
  // glints of glitter and foil
  for (const f of tub.flakes) {
    if (f.kind !== 'glitter' && f.kind !== 'foil') continue;
    const x = rnd() * w, y = rnd() * h;
    drawFlake(f, x, y, rnd() * 6.3, Math.min(1, (f.kind === 'glitter' ? 1.1 : 2.6) / Math.sqrt(area(f.ring) || 1)), 1, 0.6);
  }

  // the outline: the deckle's edge wanders, fibres creep under the frame
  const outline: Pt[] = [];
  const amp = 0.3 + bad * 4;
  const inset = 1.2 + amp;
  const edge = (from: Pt, to: Pt, nx: number, ny: number, at: number): void => {
    const len = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const steps = Math.ceil(len / 0.8);
    for (let i = 0; i < steps; i++) {
      const t = i / steps, s = at + t * len;
      const rough = 0.3 + Math.min(1, bad * 4) * 0.7;
      const off = (n(s / 13, seed) - 0.5) * 2 * amp + ((n2(s / 3.2, seed) - 0.5) * 1.3 + (n(s / 0.9, 9) - 0.5) * 0.8 + (n2(s / 1.7, 30) > 0.83 ? 1.3 : 0)) * rough;
      outline.push([from[0] + (to[0] - from[0]) * t + nx * off, from[1] + (to[1] - from[1]) * t + ny * off]);
    }
  };
  edge([inset, inset], [w - inset, inset], 0, -1, 0);
  edge([w - inset, inset], [w - inset, h - inset], 1, 0, 300);
  edge([w - inset, h - inset], [inset, h - inset], 0, 1, 600);
  edge([inset, h - inset], [inset, inset], -1, 0, 900);

  // thickness, height and the last touches to the colour
  const img = g.getImageData(0, 0, W, H);
  const d = img.data;
  const rel = r.getImageData(0, 0, W, H).data;
  const height = new Float32Array(W * H);
  const thick = new Float32Array(W * H);
  for (let py = 0, i = 0; py < H; py++) {
    const y = py / res;
    for (let px = 0; px < W; px++, i++) {
      const x = px / res;
      const t = thickness(o.skill, x, y, w, h, density(x, y), n);
      const flocs = (n2((x + y * 0.6) / 3, (y - x * 0.6) / 3) * 0.65 + n((x - y * 1.7) / 3.4, (y + x * 1.7) / 3.4) * 0.35 - 0.5) * 1.25 * (0.22 + bad * 0.5);
      const th = Math.max(0, t + flocs * (o.skill >= 1 ? 0.35 : 1));
      thick[i] = th;
      // the wire of the mould: laid lines every 1.2 mm, chain lines every 24 mm, pressed into the underside
      const laid = Math.pow(0.5 + 0.5 * Math.cos((y / 1.2) * 6.2832 + (n(x / 30, y / 30) - 0.5) * 1.2), 2);
      const chain = Math.exp(-(((((x + 7) % 24) - 12) / 0.45) ** 2));
      const grain = (n(x / 0.5, y / 0.5) - 0.5) * 0.085 + (n2(x / 1.4, y / 1.4) - 0.5) * 0.09;
      const edgeFall = Math.min(1, Math.min(x, y, w - x, h - y) / 5);
      height[i] += Math.max(0, (0.22 + 0.34 * Math.min(2.4, th) - 0.024 * laid - 0.03 * chain + grain + (rel[i * 4] / 255) * 0.09) * (0.45 + 0.55 * edgeFall));
      // a thin spot is darker (less body to scatter light) and a heap is paler and duller; the wire shows faintly
      const k = 1 + (Math.min(2, th) - 1) * (0.07 + bad * 0.09) - laid * 0.014 - chain * 0.028;
      // wads of pulp that never opened: paler, standing proud
      const wad = bad > 0.3 ? Math.min(1, Math.max(0, n2((x + y * 0.8) / 5 + 9, (y - x * 0.8) / 5) * 0.7 + n((x - y) / 1.6, (x + y) / 1.6) * 0.3 - 0.69) * 9) * bad : 0;
      height[i] += wad * 0.5;
      for (let c = 0; c < 3; c++) d[i * 4 + c] = Math.min(255, d[i * 4 + c] * k + wad * 34);
      d[i * 4 + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return { w, h, res, colour, pixels: d, height, thick, ground, outline, flecks };
}

/** Holes of a badly made sheet: rings (mm) round the places where almost no pulp lies. */
export function holes(s: Sheet, max = 5): Pt[][] {
  const out: Pt[][] = [];
  const W = Math.round(s.w * s.res);
  const n = valueNoise(77);
  const found: [number, number, number][] = [];
  for (let y = 9; y < s.h - 9; y += 1.5)
    for (let x = 9; x < s.w - 9; x += 1.5) {
      const t = s.thick[Math.round(y * s.res) * W + Math.round(x * s.res)];
      if (t < 0.32) found.push([t, x, y]);
    }
  found.sort((a, b) => a[0] - b[0]);
  const taken: [number, number][] = [];
  for (const [t, x, y] of found) {
    if (out.length >= max || taken.some(([a, b]) => Math.hypot(a - x, b - y) < 16)) continue;
    taken.push([x, y]);
    const rad = 1.2 + (0.32 - t) * 11;
    const turn = x + y;
    out.push(soaked(Array.from({ length: 18 }, (_, i) => {
      const a = (i / 18) * 6.2832;
      const k = rad * (0.25 + n(x + Math.cos(a) * 3, y + Math.sin(a) * 3) ** 2 * 2.2);
      const u = Math.cos(a) * k * 1.5, v = Math.sin(a) * k * 0.75;
      return [x + u * Math.cos(turn) - v * Math.sin(turn), y + u * Math.sin(turn) + v * Math.cos(turn)] as Pt;
    }), seeded(Math.round(x * 13 + y)), 0.9, 0.45));
  }
  return out;
}
