import { afterEach, describe, expect, it } from 'vitest';
import { attachSubjects, subjectsWanted } from '../../ai/paintSubject';
import { getInkBleed } from '../../model/papers';
import { createImageLayer, createProject } from '../../model/factory';
import type { AssetMeta, ImageLayer, Project } from '../../model/types';
import { referencedAssetIds, sanitizeLayerOptionals } from '../../project/zip';
import { useStore } from '../../state/store';
import { applyWatercolourPrint } from '../watercolour';
import { findEyes } from '../watercolourEyes';
import { boxMean } from '../watercolourNoise';
import { clearSubject } from '../watercolourPaint';

const PAPER: [number, number, number] = [245, 240, 230];
const P = getInkBleed('watercolor')!;
const lum = (d: Uint8ClampedArray, i: number) => 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2];

describe('the subject of a whole picture', () => {
  it('a finder is trusted when it says yes or no; a scrap, everything or a haze is no subject', () => {
    const of = (f: (i: number) => number) => clearSubject(Float32Array.from({ length: 1000 }, (_, i) => f(i)));
    expect(of((i) => (i < 300 ? 1 : 0))).toBe(true);
    expect(of((i) => (i < 10 ? 1 : 0))).toBe(false);
    expect(of(() => 1)).toBe(false);
    expect(of((i) => (i < 300 ? 0.6 : 0.2))).toBe(false);
  });

  it('the painter paints around the subject it is given', () => {
    const w = 240, h = 320, ppm = 4;
    const make = (cx: number) => {
      const d = new Uint8ClampedArray(w * h * 4), data = new Uint8Array(w * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        d.set([150 + (x % 7), 110, 80 + (y % 5), 255], (y * w + x) * 4);
        if (Math.hypot(x - cx, y - 160) < 55) data[y * w + x] = 255;
      }
      applyWatercolourPrint(d, w, h, 0, 0, ppm, 5, PAPER, P, { skill: 0.5, subject: { width: w, height: h, data } });
      let left = 0, right = 0;
      for (let y = 120; y < 200; y++) for (let x = 40; x < 100; x++) {
        left += lum(d, (y * w + x) * 4) / 4800;
        right += lum(d, (y * w + (w - 1 - x)) * 4) / 4800;
      }
      return left - right;
    };
    // the side with the subject is painted fuller than the loose background
    expect(make(70)).toBeLessThan(-8);
    expect(make(170)).toBeGreaterThan(8);
  }, 30000);
});

describe('eyes', () => {
  const w = 200, h = 240, q = 3;
  const blur = (a: Float32Array, mm: number) => {
    const r = Math.round(mm * q), t = new Float32Array(a.length);
    if (r > 0) for (let i = 0; i < 2; i++) boxMean(a, t, a, w, h, r);
    return a;
  };
  const picture = (spots: [number, number, number, number?][]) => Float32Array.from({ length: w * h }, (_, i) => { const s = spots.find(([x, y, r]) => Math.hypot((i % w) - x, Math.floor(i / w) - y) < r); return s ? (s[3] ?? 0.08) : 0.65; });
  const all = new Float32Array(w * h).fill(1);
  it('are found in a face, left one first', () => {
    // eyes, nose and the two corners of a mouth
    const e = findEyes(picture([[70, 90, 8], [130, 92, 8], [100, 118, 8], [84, 140, 6, 0.25], [116, 140, 6, 0.25]]), all, w, h, q, 0.6, 5, blur)!;
    expect(Math.hypot(e[0].x - 70, e[0].y - 90)).toBeLessThan(3);
    expect(Math.hypot(e[1].x - 130, e[1].y - 92)).toBeLessThan(3);
  });
  it('are the upper pair even when the corners of the mouth are clearer', () => {
    const e = findEyes(picture([[70, 90, 8, 0.3], [130, 92, 8, 0.3], [100, 118, 8, 0.3], [72, 142, 8, 0.05], [128, 142, 8, 0.05]]), all, w, h, q, 0.6, 5, blur)!;
    expect(e[0].y).toBeLessThan(100);
    expect(e[1].y).toBeLessThan(100);
  });
  it('two dark spots alone are no face, nor is a plain picture', () => {
    expect(findEyes(picture([[70, 90, 8], [130, 92, 8]]), all, w, h, q, 0.6, 5, blur)).toBeNull();
    expect(findEyes(picture([]), all, w, h, q, 0.6, 5, blur)).toBeNull();
  });
});

describe('light parts and gaps', () => {
  const w = 480, h = 480, ppm = 8;
  /** Light skin with a bright spot in the middle, between two darker colours that meet along wavy lines. */
  const paint = (skill: number) => {
    const d = new Uint8ClampedArray(w * h * 4), all = new Uint8Array(w * h).fill(255);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const r = Math.hypot(x - 240, y - 240), wave = x + 14 * Math.sin(y / 17);
      d.set(r < 40 ? [252, 248, 244, 255] : r < 130 ? [246, 224, 210, 255] : wave < 160 ? [60, 90, 140, 255] : wave < 320 ? [150, 80, 50, 255] : [70, 110, 60, 255], (y * w + x) * 4);
    }
    applyWatercolourPrint(d, w, h, 0, 0, ppm, 5, PAPER, P, { skill, subject: { width: w, height: h, data: all } });
    return d;
  };
  it('skin gets a breath of colour from Weekend crafter up, the brightest spot stays paper', () => {
    const chroma = (d: Uint8ClampedArray, r0: number, r1: number) => {
      let s = 0, n = 0;
      for (let i = 0; i < w * h; i++) {
        const r = Math.hypot((i % w) - 240, Math.floor(i / w) - 240);
        if (r < r0 || r >= r1) continue;
        s += d[i * 4] - d[i * 4 + 2];
        n++;
      }
      return s / n - (PAPER[0] - PAPER[2]);
    };
    const d = paint(0.5);
    expect(chroma(d, 70, 110)).toBeGreaterThan(3);
    expect(chroma(d, 0, 15)).toBeLessThan(1.5);
  }, 30000);
  it('leaves no row of white dots where two colours meet', () => {
    const d = paint(0.5), bare = Uint8Array.from({ length: w * h }, (_, i) => (d[i * 4] > PAPER[0] * 0.955 && d[i * 4 + 1] > PAPER[1] * 0.955 && d[i * 4 + 2] > PAPER[2] * 0.955 ? 1 : 0));
    let dots = 0;
    for (let s = 0; s < w * h; s++) {
      if (!bare[s]) continue;
      const st = [s];
      bare[s] = 0;
      for (let k = 0; k < st.length; k++) for (const e of [st[k] - 1, st[k] + 1, st[k] - w, st[k] + w]) if (bare[e]) {
        bare[e] = 0;
        st.push(e);
      }
      if (st.length < 5) dots++; // under 0.3 mm
    }
    expect(dots).toBeLessThan(3);
  }, 30000);
});

describe('a plain colour as a wash', () => {
  const w = 300, h = 300, ppm = 12;
  const disc = { width: w, height: h, data: Uint8Array.from({ length: w * h }, (_, i) => (Math.hypot((i % w) - 150, Math.floor(i / w) - 150) < 130 ? 255 : 0)) };
  const wash = (skill: number) => {
    const d = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) d.set([40, 120, 170, 255], i * 4);
    applyWatercolourPrint(d, w, h, 0, 0, ppm, 5, PAPER, { ...P, granulation: 0 }, { uniform: true, mask: disc, skill });
    return d;
  };
  const ring = (d: Uint8ClampedArray, from: number, to: number) => {
    let s = 0, n = 0;
    for (let i = 0; i < w * h; i++) {
      const r = Math.hypot((i % w) - 150, Math.floor(i / w) - 150);
      if (r < from || r >= to) continue;
      s += lum(d, i * 4);
      n++;
    }
    return s / n;
  };
  it('dries in a darker rim along the outline of the shape', () => {
    const d = wash(0.5);
    expect(ring(d, 126, 130)).toBeLessThan(ring(d, 100, 115) - 6);
  });
  it('has one accident below God-like and is still the same every time', () => {
    expect(wash(0.5)).toEqual(wash(0.5));
    let far = 0;
    const a = wash(0.5), b = wash(1);
    for (let i = 0; i < w * h; i++) if (disc.data[i] && Math.abs(lum(a, i * 4) - lum(b, i * 4)) > 6) far++;
    expect(far).toBeGreaterThan(400);
  });
});

describe('the found subject on the card', () => {
  const meta = (id: string, kind: AssetMeta['kind']): AssetMeta => ({ id, name: id, kind, mime: 'image/png', width: 10, height: 10 }) as AssetMeta;
  const card = (paper: 'watercolor' | 'printer'): Project => {
    const p = createProject({ styleId: 'cutglue' });
    p.assets.pic = meta('pic', 'source');
    const l = createImageLayer(p, { sourceAssetId: 'pic', maskAssetId: null, crop: { x: 0, y: 0, w: 10, h: 10 } });
    l.look = { ...l.look, paper: { ...l.look.paper, type: paper } };
    p.layers.push(l);
    return p;
  };
  const before = useStore.getState();
  afterEach(() => useStore.setState(before, true));

  it('is only looked for on watercolour paper, and only for a whole picture', () => {
    expect(subjectsWanted(card('watercolor')).length).toBe(1);
    expect(subjectsWanted(card('printer')).length).toBe(0);
    const cut = card('watercolor');
    (cut.layers[0] as ImageLayer).maskAssetId = 'm';
    expect(subjectsWanted(cut).length).toBe(0);
  });
  it('is kept with the card, without an undo step and without making a saved card unsaved', () => {
    useStore.setState({ project: card('watercolor'), dirty: false, past: [], future: [] });
    attachSubjects(new Map([['pic', meta('found', 'mask')]]));
    const s = useStore.getState(), l = s.project.layers[0] as ImageLayer;
    expect(l.paintSubject).toEqual({ of: 'pic', mask: 'found' });
    expect(s.project.assets.found).toBeDefined();
    expect(s.past.length).toBe(0);
    expect(s.dirty).toBe(false);
    expect(referencedAssetIds(s.project).has('found')).toBe(true);
    // another picture in the same place needs its own answer
    expect(subjectsWanted({ ...s.project, layers: [{ ...l, sourceAssetId: 'other' }] }).length).toBe(1);
  });
  it('a damaged entry in a file is dropped', () => {
    const l = card('watercolor').layers[0] as ImageLayer;
    (l as unknown as Record<string, unknown>).paintSubject = { of: 5 };
    sanitizeLayerOptionals(l);
    expect('paintSubject' in l).toBe(false);
  });
});
