import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { createProject } from '../../model/factory';
import { resolveLook } from '../../model/look';
import { packProject, PROJECT_JSON, unpackProject } from '../../project/zip';
import { cardFaceKey } from '../cardInk';
import { applyHomeInk, inkColour, printsDull } from '../homeInk';

const lum = (c: readonly number[]): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

describe('the colours of a home printer on uncoated paper', () => {
  it('keeps greys, white, black and mild or deep colours as they are', () => {
    for (const c of [[0, 0, 0], [1, 1, 1], [0.2, 0.2, 0.2], [0.55, 0.4, 0.3], [0.2, 0.25, 0.3], [0.03, 0.002, 0.002], [0.012, 0.076, 0.35], [0.5, 0.03, 0.03]] as const) {
      const o = inkColour(c[0], c[1], c[2]);
      for (let i = 0; i < 3; i++) expect(Math.abs(o[i] - c[i])).toBeLessThan(0.012);
    }
  });

  it('draws the pure colours in to what inks can do: green and blue most', () => {
    const red = inkColour(1, 0, 0), green = inkColour(0, 1, 0), blue = inkColour(0, 0, 1);
    expect(red[0]).toBeCloseTo(0.6, 2);
    expect(green[1]).toBeCloseTo(0.22, 2);
    expect(blue[2]).toBeCloseTo(0.32, 2);
    expect(lum(green) / lum([0, 1, 0])).toBeLessThan(0.3);
    const yellow = inkColour(1, 1, 0);
    expect(yellow[0]).toBeGreaterThan(0.94);
    expect(yellow[1]).toBeGreaterThan(0.8);
  });

  it('never steps: a ramp from grey to a pure colour moves smoothly', () => {
    for (const end of [[1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 0.6, 0]] as const) {
      let was = inkColour(0.5, 0.5, 0.5), high = 0;
      for (let t = 0.02; t <= 1.0001; t += 0.02) {
        const c = end.map((e) => 0.5 + (e - 0.5) * t), now = inkColour(c[0], c[1], c[2]);
        for (let i = 0; i < 3; i++) expect(Math.abs(now[i] - was[i])).toBeLessThan(0.05);
        was = now;
        // (the strongest channel of the colour asked for never falls as it is asked for more strongly)
        const top = end.indexOf(1);
        expect(now[top]).toBeGreaterThan(high - 0.02);
        high = now[top];
      }
    }
  });

  it('changes the colour and leaves the alpha', () => {
    const d = new Uint8ClampedArray([0, 255, 0, 200, 128, 128, 128, 7, 0, 255, 0, 3]);
    applyHomeInk(d);
    expect(d[1]).toBeLessThan(140);
    expect([d[3], d[7], d[11]]).toEqual([200, 7, 3]);
    expect([d[4], d[5], d[6]]).toEqual([128, 128, 128]);
    expect([d[8], d[9], d[10]]).toEqual([d[0], d[1], d[2]]);
  });

  it('leaves alone only what the ink reaches, and gives the same in slices as in one go', () => {
    const lin = (v: number): number => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
    const all: number[] = [];
    for (let r = 0; r < 256; r += 15) for (let g = 0; g < 256; g += 15) for (let b = 0; b < 256; b += 15) all.push(r, g, b, 255);
    const whole = new Uint8ClampedArray(all), parts = new Uint8ClampedArray(all);
    applyHomeInk(whole);
    for (let at = 0; at < all.length / 4; at += 1000) applyHomeInk(parts, at, at + 1000);
    expect(parts).toEqual(whole);
    let same = 0;
    for (let i = 0; i < all.length; i += 4) {
      const c = inkColour(lin(all[i]), lin(all[i + 1]), lin(all[i + 2]));
      for (let k = 0; k < 3; k++) expect(Math.abs(lin(whole[i + k]) - c[k])).toBeLessThan(0.006); // (a step of the picture)
      if (whole[i] === all[i] && whole[i + 1] === all[i + 1] && whole[i + 2] === all[i + 2]) same++;
    }
    expect(same).toBeGreaterThan(500);
  });

  it('is for inkjet and photo prints on uncoated paper only', () => {
    expect(printsDull('printer', 'inkjet')).toBe(true);
    expect(printsDull('cardstock', 'auto')).toBe(true);
    expect(printsDull('printer', 'photo')).toBe(true);
    expect(printsDull('glossy-photo', 'auto')).toBe(false);
    expect(printsDull('matte-photo', 'photo')).toBe(false);
    expect(printsDull('printer', 'halftone')).toBe(false);
    expect(printsDull('printer', 'none')).toBe(false);
  });

  it('is only in cards made since: an older file keeps its colours', async () => {
    const p = createProject();
    const layer = { kind: 'image' as const, look: {}, seed: 1 };
    p.background = { ...p.background, imageAssetId: 'a', paper: { ...p.background.paper, type: 'printer', printMode: 'inkjet' } };
    expect(p.printedAs).toBe(1);
    expect(resolveLook(p, layer).paper.homeInk).toBe(true);
    expect(cardFaceKey(p)).toBe('a|ink');
    const bytes = await packProject(p, []);
    expect(unpackProject(bytes).project.printedAs).toBe(1);
    const files = unzipSync(bytes), json = JSON.parse(strFromU8(files[PROJECT_JSON])) as Record<string, unknown>;
    delete json.printedAs;
    const old = unpackProject(zipSync({ ...files, [PROJECT_JSON]: strToU8(JSON.stringify(json)) })).project;
    expect(old.printedAs).toBeUndefined();
    expect(resolveLook(old, layer).paper.homeInk).toBeUndefined();
    expect(cardFaceKey({ ...p, printedAs: undefined })).toBe('a');
  });
});
