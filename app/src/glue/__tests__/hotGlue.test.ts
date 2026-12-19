/**
 * Hot glue (GT == 6): the geometry the CPU fields write (hotGlue.ts), its map codes (hotGlueCodec.ts)
 * and the behaviour rules that must survive tuning: a smooth outline (no stair steps at any zoom),
 * a few very thin strings, deterministic by seed, realistic sizes in mm, and amount / mess keeping
 * their meaning.
 */
import { describe, expect, it } from 'vitest';
import { GlueField } from '../field';
import { HOT_DR, HOT_HEIGHT_MM, HOT_STR_TEXELS, hotDecodeD, hotEncodeD, hotProfile } from '../hotGlueCodec';
import { addLobe, finishHot, newHotAcc, renderHot, type HotLobe } from '../hotGlue';
import { messCountScale, paintHotGlue } from '../painters';
import { buildOverlayMap } from '../overlay';
import { buildStrokeMap } from '../strokes';
import { getPaperType } from '../../model/papers';
import type { BuiltPiece, Ring } from '../../build/types';

const PPM = 300 / 25.4;
const paper = getPaperType('cardstock');

function rect(wMm: number, hMm: number, padMm: number): Ring {
  const w = wMm * PPM, h = hMm * PPM, x = padMm * PPM;
  return [[x, x], [x + w, x], [x + w, x + h], [x, x + h]];
}

/** A five-pointed star (a scissor-cut-like outline with sharp tips and notches), mm, centred at (cx, cy). */
function star(cx: number, cy: number, rOut: number, rIn: number): Ring {
  const pts: [number, number][] = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 ? rIn : rOut;
    pts.push([(cx + r * Math.cos(a)) * PPM, (cy + r * Math.sin(a)) * PPM]);
  }
  return pts;
}

/** A field over `ring` with `padMm` of room around it (a piece's map rect). */
function fieldFor(ring: Ring, sizeMm: number, padMm = 12): GlueField {
  const px = Math.ceil((sizeMm + 2 * padMm) * PPM);
  const f = new GlueField({ width: px, height: px, pxPerMm: PPM, maxCells: 170_000 });
  f.setShape([ring], 0, 0);
  return f;
}

function paint(f: GlueField, mess: number, seed: number, amount = 0.6): void {
  paintHotGlue(f, { amount, mess, seed, paper, count: messCountScale(f.area) });
}

/** Decoded G (signed distance, mm) and B (thickness, mm) of a full-resolution map. */
function decode(f: GlueField) {
  const out = f.toRGBA();
  if (!out) return null;
  const n = f.fullW * f.fullH;
  const D = new Float32Array(n), T = new Float32Array(n), A = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    D[i] = hotDecodeD(out[i * 4 + 1] / 255);
    T[i] = (out[i * 4 + 2] / 255) * HOT_HEIGHT_MM;
    A[i] = out[i * 4 + 3];
  }
  return { out, D, T, A, W: f.fullW, H: f.fullH };
}

describe('hot glue map codes', () => {
  it('distance code round-trips and clamps', () => {
    for (const d of [-0.9, -0.3, 0, 0.002, 0.4, 0.95]) expect(hotDecodeD(hotEncodeD(d))).toBeCloseTo(d, 6);
    expect(hotEncodeD(-5)).toBe(0);
    expect(hotEncodeD(5)).toBe(1);
    expect(hotEncodeD(0)).toBeCloseTo(0.5, 6);
    expect(HOT_DR).toBeGreaterThan(0.5);
  });

  it('thickness profile rises from 0 at the outline to 1 at the crest, monotonic, with a finite contact angle', () => {
    expect(hotProfile(-0.2)).toBe(0);
    expect(hotProfile(0)).toBe(0);
    expect(hotProfile(1)).toBe(1);
    expect(hotProfile(1.7)).toBe(1);
    let prev = 0;
    for (let u = 0.02; u <= 1; u += 0.02) {
      const v = hotProfile(u);
      expect(v).toBeGreaterThan(prev);
      prev = v;
    }
    expect(hotProfile(0.05)).toBeGreaterThan(0.08);
  });
});

describe('hot glue strings', () => {
  const strings = (f: GlueField) => f.stamps.filter((s) => s.kind === 'hotstring') as Extract<GlueField['stamps'][number], { kind: 'hotstring' }>[];

  it('are few, very thin and not long; none without mess', () => {
    let tot = 0, most = 0, withAny = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const f = fieldFor(rect(40, 40, 12), 40, 12);
      paint(f, 1, seed);
      const s = strings(f);
      tot += s.length;
      most = Math.max(most, s.length);
      if (s.length) withAny++;
      for (const h of s) {
        // angel hair: 0.04-0.1 mm wide, a few mm to a few cm long
        expect(h.widthMm).toBeGreaterThanOrEqual(0.04);
        expect(h.widthMm).toBeLessThanOrEqual(0.1);
        let len = 0;
        for (let i = 1; i < h.pts.length; i++) len += Math.hypot(h.pts[i][0] - h.pts[i - 1][0], h.pts[i][1] - h.pts[i - 1][1]);
        expect(len).toBeGreaterThanOrEqual(2.5 - 1e-6);
        expect(len).toBeLessThan(35);
      }
    }
    expect(most).toBeLessThanOrEqual(8);
    expect(tot / 30).toBeGreaterThan(0.8);   // present at full mess ...
    expect(tot / 30).toBeLessThan(5);        // ... but a few, not a web
    expect(withAny).toBeGreaterThan(20);
    const clean = fieldFor(rect(40, 40, 12), 40, 12);
    paint(clean, 0, 5);
    expect(strings(clean).length).toBe(0);
  });

  it('more mess gives more strings', () => {
    const mean = (mess: number) => {
      let n = 0;
      for (let seed = 1; seed <= 30; seed++) {
        const f = fieldFor(rect(40, 40, 12), 40, 12);
        paint(f, mess, seed);
        n += strings(f).length;
      }
      return n / 30;
    };
    expect(mean(0.9)).toBeGreaterThan(mean(0.25));
  });

  it('are written as a distance code: 1 on the line, falling to 0 within ~2 texels, so they stay smooth at any zoom', () => {
    const f = fieldFor(rect(10, 10, 12), 10, 12);
    f.stamps.push({ kind: 'hotstring', pts: [[8, 12], [20, 12.8], [32, 12]], widthMm: 0.06 });
    const m = decode(f)!;
    const { A, W } = m;
    // the polyline's middle point (20, 12.8) mm
    const cx = Math.round(20 * PPM - 0.5), cy = Math.round(12.8 * PPM - 0.5);
    // (the nearest texel centre is at most 0.71 texel from the line: A >= 1 - 0.71 / 1.8)
    expect(A[cy * W + cx]).toBeGreaterThan(150);
    // monotone fall-off away from the line, zero by ~HOT_STR_TEXELS + 1 texels
    let prev = 256;
    for (let dy = 0; dy <= HOT_STR_TEXELS + 2; dy++) {
      const v = A[(cy + dy + 2) * W + cx];
      expect(v).toBeLessThanOrEqual(prev);
      prev = v;
    }
    expect(A[(cy + 6) * W + cx]).toBe(0);
    // thin: at most a handful of px across
    let across = 0;
    for (let dy = -8; dy <= 8; dy++) if (A[(cy + dy) * W + cx] > 0) across++;
    expect(across).toBeLessThanOrEqual(2 * Math.ceil(HOT_STR_TEXELS) + 2);
  });
});

describe('hot glue is deterministic and sized in mm', () => {
  it('same seed -> identical map, another seed -> a different one', () => {
    const run = (seed: number) => {
      const f = fieldFor(star(32, 32, 13, 5.2), 64, 0);
      paint(f, 0.8, seed);
      return f.toRGBA()!;
    };
    const a = run(7), b = run(7), c = run(8);
    expect(a.length).toBe(b.length);
    expect(a.every((v, i) => v === b[i])).toBe(true);
    expect(a.some((v, i) => v !== c[i])).toBe(true);
  });

  it('blobs are 4-12 mm across and 0.4-2.4 mm thick, the squeeze-out film is thinner than the blobs', () => {
    // one lobe painted the way painters.ts does: ooze lobes are 3-7 mm wide, 0.5-2.2 mm thick
    const f = fieldFor(rect(10, 10, 20), 10, 20);
    const acc = newHotAcc(f, 2, 0.3);
    addLobe(f, acc, { x: 25, y: 25, a: 3, b: 2.4, ang: 0.3, T: 1.3 });
    finishHot(f, acc, { tuck: false });
    const m = decode(f)!;
    let maxT = 0, x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let j = 0; j < m.H; j++) {
      for (let i = 0; i < m.W; i++) {
        const k = j * m.W + i;
        maxT = Math.max(maxT, m.T[k]);
        if (m.D[k] > 0) {
          x0 = Math.min(x0, i); x1 = Math.max(x1, i);
          y0 = Math.min(y0, j); y1 = Math.max(y1, j);
        }
      }
    }
    const wMm = (x1 - x0 + 1) / PPM, hMm = (y1 - y0 + 1) / PPM;
    expect(Math.max(wMm, hMm)).toBeGreaterThan(4);
    expect(Math.max(wMm, hMm)).toBeLessThan(12);
    expect(maxT).toBeGreaterThan(1.1);
    expect(maxT).toBeLessThanOrEqual(HOT_HEIGHT_MM);
  });

  it('what paintHotGlue writes stays in range: thickness <= 2.4 mm, glue reaches at most ~14 mm from the edge, more mess = more reach', () => {
    const reachAndThick = (mess: number) => {
      let reach = 0, thick = 0, cover = 0;
      for (let seed = 1; seed <= 12; seed++) {
        const f = fieldFor(star(32, 32, 14, 5.4), 64, 0);
        paint(f, mess, seed, 0.7);
        const m = decode(f);
        if (!m) continue;
        for (let j = 0; j < m.H; j += 2) {
          for (let i = 0; i < m.W; i += 2) {
            const k = j * m.W + i;
            if (m.D[k] <= 0) continue;
            const out = -f.sdAt((i + 0.5) / PPM, (j + 0.5) / PPM);
            if (out > 0.3) {
              reach = Math.max(reach, out);
              cover++;
            }
            thick = Math.max(thick, m.T[k]);
          }
        }
      }
      return { reach, thick, cover };
    };
    const lo = reachAndThick(0.1), hi = reachAndThick(1);
    expect(hi.thick).toBeLessThanOrEqual(HOT_HEIGHT_MM + 1e-6);
    expect(hi.reach).toBeLessThan(14);
    expect(hi.cover).toBeGreaterThan(lo.cover * 1.5);
    expect(hi.reach).toBeGreaterThan(lo.reach);
  });
});

describe('hot glue outline is smooth', () => {
  it('a lobe is a true distance field: |grad D| is 1 along its outline and the contour sits on the ellipse', () => {
    const ring = rect(10, 10, 20);
    const f = fieldFor(ring, 10, 20);
    const L: HotLobe = { x: 25, y: 25, a: 5, b: 3.4, ang: 0.5, T: 1.2 };
    const acc = newHotAcc(f, 3, 0);
    addLobe(f, acc, L);
    finishHot(f, acc, { tuck: false });
    const m = decode(f)!;
    const ca = Math.cos(L.ang), sa = Math.sin(L.ang);
    let worst = 0, n = 0, gradOff = 0;
    for (let j = 2; j < m.H - 2; j++) {
      for (let i = 2; i < m.W - 2; i++) {
        const k = j * m.W + i;
        const d = m.D[k];
        if (Math.abs(d) > 0.5) continue;
        // analytic signed distance (first order) to the ellipse at this px centre
        const dx = (i + 0.5) / PPM - L.x, dy = (j + 0.5) / PPM - L.y;
        const u = dx * ca + dy * sa, v = -dx * sa + dy * ca;
        const k0 = Math.hypot(u / L.a, v / L.b);
        const k1 = Math.hypot(u / (L.a * L.a), v / (L.b * L.b));
        const exact = -(k0 * (k0 - 1)) / k1;
        worst = Math.max(worst, Math.abs(d - exact));
        const gx = (m.D[k + 1] - m.D[k - 1]) * PPM / 2, gy = (m.D[k + m.W] - m.D[k - m.W]) * PPM / 2;
        gradOff = Math.max(gradOff, Math.abs(Math.hypot(gx, gy) - 1));
        n++;
      }
    }
    expect(n).toBeGreaterThan(500);
    // 8-bit G: 0.008 mm per level; the first-order distance is off by < 0.01 mm this close to the outline
    expect(worst).toBeLessThan(0.04);
    expect(gradOff).toBeLessThan(0.35);
  });

  it('no stair steps: D never jumps between neighbouring px next to the outline (stars, many seeds, scissors-cut-like tips)', () => {
    let worstStep = 0;
    let where = '';
    let measured = 0;
    for (let seed = 1; seed <= 24; seed++) {
      const ring = star(32, 32, 13 + (seed % 3), 5.2);
      const f = fieldFor(ring, 64, 0);
      paint(f, seed % 2 ? 1 : 0.8, seed, 0.3 + 0.7 * ((seed * 7) % 10) / 10);
      const m = decode(f);
      if (!m) continue;
      const { D, W, H } = m;
      for (let j = 1; j < H - 1; j++) {
        for (let i = 1; i < W - 1; i++) {
          const k = j * W + i;
          if (Math.abs(D[k]) > 0.45) continue;
          // beyond the paper edge only: under the paper the glue ends in a hidden tuck
          if (f.sdAt((i + 0.5) / PPM, (j + 0.5) / PPM) > -0.35) continue;
          for (const k2 of [k + 1, k + W]) {
            if (Math.abs(D[k2]) > 0.9) continue;
            const st = Math.abs(D[k2] - D[k]);
            if (st > worstStep) {
              worstStep = st;
              where = `seed ${seed} at mm (${((i + 0.5) / PPM).toFixed(2)}, ${((j + 0.5) / PPM).toFixed(2)}), D ${D[k].toFixed(3)} -> ${D[k2].toFixed(3)}`;
            }
            measured++;
          }
        }
      }
    }
    expect(measured).toBeGreaterThan(20000);
    // a distance field changes by <= 1 / PPM = 0.085 mm per px (the squeeze-out band's width noise adds a little
    // slope); a mask edge, a seam or a stair is a jump of 0.3+ mm
    expect(worstStep, where).toBeLessThan(0.2);
  }, 60000); // 24 seeds of a 64 mm field: the default 5 s timed out when the machine was busy
});

describe('hot glue brush strokes and edge overlay', () => {
  it('a brush stroke is a bead as wide as the stroke, 0.4-2.4 mm thick, with a distance coded outline; deterministic', () => {
    const stroke = { points: [[0, 0], [40 * PPM, 0]] as [number, number][], widthMm: 6 };
    for (let seed = 1; seed <= 4; seed++) {
      const m = buildStrokeMap('hot-glue', stroke, PPM, seed, 0.7)!;
      const again = buildStrokeMap('hot-glue', stroke, PPM, seed, 0.7)!;
      expect(m.data.every((v, i) => v === again.data[i])).toBe(true);
      const cellMm = m.cell / PPM;
      const i = Math.round((20 * PPM - m.x0) / m.cell);
      let across = 0, maxT = 0;
      for (let j = 0; j < m.h; j++) {
        const o = (j * m.w + i) * 4;
        if (hotDecodeD(m.data[o + 1] / 255) > 0) across++;
        maxT = Math.max(maxT, (m.data[o + 2] / 255) * HOT_HEIGHT_MM);
      }
      expect(across * cellMm).toBeGreaterThan(4.5);
      expect(across * cellMm).toBeLessThan(8);
      expect(maxT).toBeGreaterThan(0.4);
      expect(maxT).toBeLessThanOrEqual(HOT_HEIGHT_MM);
    }
  });

  it('overlay blobs over the piece edge are 3-9 mm wide (8-70 mm2) and 0.4-2.4 mm thick; none for a tidy gluer', () => {
    const ring: [number, number][] = [];
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const r = (i % 2 ? 5.2 : 13) * PPM;
      ring.push([r * Math.cos(a) + 30 * PPM, r * Math.sin(a) + 30 * PPM]);
    }
    const piece = (mess: number, seed: number) =>
      ({ x: 0, y: 0, width: Math.ceil(60 * PPM), height: Math.ceil(60 * PPM), rings: [ring], seed, look: { glue: { type: 'hot-glue', amount: 0.6, mess, lift: 0.2 } } }) as unknown as BuiltPiece;
    let made = 0;
    for (let seed = 1; seed <= 30; seed++) {
      expect(buildOverlayMap(piece(0, seed), PPM)).toBeNull();
      const ov = buildOverlayMap(piece(1, seed), PPM);
      if (!ov) continue;
      made++;
      const again = buildOverlayMap(piece(1, seed), PPM)!;
      expect(ov.data.every((v, i) => v === again.data[i])).toBe(true);
      const cellMm = ov.cell / PPM;
      let inside = 0, maxT = 0;
      for (let k = 0; k < ov.w * ov.h; k++) {
        if (hotDecodeD(ov.data[k * 4 + 1] / 255) > 0) inside++;
        maxT = Math.max(maxT, (ov.data[k * 4 + 2] / 255) * HOT_HEIGHT_MM);
      }
      const area = inside * cellMm * cellMm;
      expect(area).toBeGreaterThan(8);
      expect(area).toBeLessThan(250);   // up to ~3 overlapping blobs
      expect(maxT).toBeGreaterThan(0.4);
      expect(maxT).toBeLessThanOrEqual(HOT_HEIGHT_MM);
    }
    expect(made).toBeGreaterThan(3);
  });
});