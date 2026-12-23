import { describe, expect, it } from 'vitest';
import { tornBand } from '../materials';
import type { RtMaterial, RtMesh, V3 } from '../scene';
import { denoiseWgsl, traceWgsl } from '../shaders';
import { NEEDS } from '../photo/needs';
import { backPage, pageInk } from './backPage';
import { DRIED, HOT, WET, brushedOut, domed } from './bead';
import { MATS, MAT_SLOPE, fibreMat, matTexels } from './fibres';
import { CLEAR, MATTER, MATTER_FLOATS, glueMatter, matterOf, matterRows, photoMaterial, tapeMatter } from './table';
import { woolHairs, woolMap } from './wool';
import { COLOURS, DEPTHS, absorptionTable, depthAt, sheetOf, walks } from './walk';

describe('light inside a sheet', () => {
  it('loses nothing in a sheet that absorbs nothing', () => {
    for (const depth of [1, 6, 24]) {
      const s = sheetOf(walks(depth, 4000, 5), 0);
      expect(s.front + s.back).toBeGreaterThan(0.995);
      expect(s.front + s.back).toBeLessThanOrEqual(1);
    }
  });

  it('lets less through the thicker the sheet, close to 1 / (1 + 3/4 depth)', () => {
    for (const depth of [1, 4, 12]) expect(Math.abs(sheetOf(walks(depth, 8000, 6), 0).back - 1 / (1 + 0.75 * depth))).toBeLessThan(0.04);
  });

  it('a sheet shows the colour it is given, in other walks than the table was made of', () => {
    const table = absorptionTable(3000);
    for (const row of [6, 10, DEPTHS - 1]) {
      const w = walks(depthAt(row), 12000, 999);
      for (const j of [8, 16, 24, 32, 40]) {
        const want = (j / (COLOURS - 1)) ** 2;
        expect(Math.abs(sheetOf(w, table[row * COLOURS + j] ** 2).over - want)).toBeLessThan(0.02);
      }
    }
  });

  it('absorbs more the darker the colour', () => {
    const t = absorptionTable(600);
    for (let i = 0; i < DEPTHS; i++) for (let j = 1; j < COLOURS; j++) expect(t[i * COLOURS + j]).toBeLessThanOrEqual(t[i * COLOURS + j - 1] + 1e-6);
  });
});

describe('fibre mats', () => {
  const n = 512;
  it('are the same every time and repeat without a seam', () => {
    const a = matTexels(n, MATS.fine, 7);
    expect(matTexels(n, MATS.fine, 7)).toEqual(a);
    const { height: H } = fibreMat(n, MATS.coarse, 7);
    let seam = 0, inside = 0;
    for (let y = 0; y < n; y++) {
      seam += Math.abs(H[y * n] - H[y * n + n - 1]);
      inside += Math.abs(H[y * n + 200] - H[y * n + 199]);
    }
    expect(seam).toBeLessThan(inside * 1.4);
  });

  it('have the spread of heights the shader reckons with, and slopes a texel can hold', () => {
    for (const id of ['coarse', 'fine'] as const) {
      const m = 2048, { height: H } = fibreMat(m, MATS[id], 101);
      let s = 0, steep = 0;
      for (let i = 0; i < H.length; i++) {
        s += H[i] * H[i];
        if (Math.abs(H[(i + 1) % H.length] - H[i]) * (m / 10) > MAT_SLOPE) steep++;
      }
      // (two mats, each at 0.75)
      expect(Math.abs((0.75 * Math.SQRT2 * Math.sqrt(s / H.length)) / MATS[id].sd - 1)).toBeLessThan(0.15);
      expect(steep / H.length).toBeLessThan(0.01);
    }
  });
});

describe('smooth card', () => {
  it('has fine tooth and no lumps: heights averaged over half a mm say next to nothing', () => {
    const m = 2048, { height: H } = fibreMat(m, MATS.fine, 101), b = Math.round((0.5 * m) / 10), k = Math.floor(m / b);
    let broad = 0;
    for (let y = 0; y < k; y++) for (let x = 0; x < k; x++) {
      let s = 0;
      for (let j = 0; j < b; j++) for (let i = 0; i < b; i++) s += H[(y * b + j) * m + x * b + i];
      broad += (s / b / b) ** 2;
    }
    // (mm. With swells left in, which looked like a plastered wall in a photo, it was 0.0059)
    expect(Math.sqrt(broad / k / k)).toBeLessThan(0.0025);
  });

  it('keeps its tooth in the noise filter of a photo', () => {
    expect(denoiseWgsl('photo')).toContain('- bx * m.x - by * m.y');
    expect(denoiseWgsl('live')).not.toContain('nm +=');
    expect(traceWgsl('photo')).toContain('fibreLod = matLod(pxMm)');
  });
});

describe('cotton wool', () => {
  // a tent, 10 x 10 mm and 4 high, on a card at 1 mm
  const positions = new Float32Array([0, 0, 1, 10, 0, 1, 10, 10, 1, 0, 10, 1, 5, 5, 5]), normals = new Float32Array(15).map((_, i) => (i % 3 === 2 ? 1 : 0)), indices = new Uint32Array([0, 1, 4, 1, 2, 4, 2, 3, 4, 3, 0, 4]);
  it('has a map of its heights, clear outside of it', () => {
    const { tex, box, low, high } = woolMap({ positions, indices }, 12);
    expect([low, high]).toEqual([1, 4]);
    const at = (x: number, y: number): number => (tex.data[4 * (Math.round(((y - box[1]) / box[3]) * tex.height - 0.5) * tex.width + Math.round(((x - box[0]) / box[2]) * tex.width - 0.5)) + 3] / 255) * high;
    expect(at(5, 5)).toBeGreaterThan(3.9);
    expect(at(2.5, 5)).toBeCloseTo(2, 0);
    expect(at(-0.15, 5)).toBe(0);
  });
  it('has the same loose fibres every time, near it and nowhere else', () => {
    const m = { positions, normals, indices }, a = woolHairs(m, 12, 5);
    expect(woolHairs(m, 12, 5)).toEqual(a);
    expect(woolHairs(m, 12, 6).positions).not.toEqual(a.positions);
    expect(a.indices.length).toBeGreaterThan(1000);
    for (let i = 0; i < a.positions.length; i++) { expect(Number.isFinite(a.positions[i])).toBe(true); expect(Math.abs(a.positions[i] - 5)).toBeLessThan(5 + 8); }
  });
  it('is in a photo of a card that has some, and never in the live picture', () => {
    expect(traceWgsl('live')).not.toContain('meetWool');
    expect(traceWgsl('photo', new Set(['clear']))).not.toContain('meetWool');
    expect(traceWgsl('photo', new Set(['clear', 'wool']))).toContain('return meetWool(');
  });
});

describe('which matter a body has', () => {
  it('papers have one, foil and glitter have none in front and are paper behind and at the cut', () => {
    expect(matterOf('construction', 'front')).toBe('woolly');
    expect(matterOf('glossy-photo', 'front')).toBe('coated');
    expect(matterOf('foil', 'front')).toBeUndefined();
    expect(matterOf('foil', 'wall')).toBe('plain');
    expect(matterOf('glossy-photo', 'back')).toBe('plain');
  });

  it('gives a row per material, zeros for what is not paper', () => {
    const base = { color: [1, 1, 1], transmit: 0.2, thicknessMm: 0.1 } as unknown as RtMaterial;
    const rows = matterRows([base, { ...base, matter: 'plain' }], ['coarse', 'fine']);
    expect(rows.length).toBe(2 * MATTER_FLOATS);
    expect([...rows.slice(0, MATTER_FLOATS)].every((v) => v === 0)).toBe(true);
    const [kind, depth, free, layer] = rows.slice(MATTER_FLOATS);
    expect([kind, layer]).toEqual([1, 1]);
    expect(depth).toBeCloseTo((1 / 0.2 - 1) / 0.75, 4);
    expect(depth * free).toBeCloseTo(0.1, 4);
    expect(photoMaterial(base)).toBe(base);
    for (const m of Object.values(MATTER)) expect(m.relief).toBeGreaterThan(0);
  });

  it('glue and tape have a word of their own; duct tape keeps the look the app paints', () => {
    expect(['pva', 'milk', 'hot', 'glitter', 'thread'].map((l) => glueMatter(l))).toEqual(['glue-dry', 'glue-wet', 'glue-hot', 'glue-glitter', undefined]);
    expect(glueMatter('pva', true)).toBe('glue-smear');
    expect(glueMatter('milk', true)).toBe('glue-wet');
    expect(['clear', 'masking', 'washi', 'duct', 'electrical', undefined].map(tapeMatter)).toEqual(['tape-clear', 'tape-masking', 'tape-washi', undefined, undefined, undefined]);
  });

  it('clear matter: a kind of its own in the table, wet white glue hides the paper, dried glue does not', () => {
    const base = { color: [1, 1, 1], transmit: 0, thicknessMm: 0.1 } as unknown as RtMaterial;
    const rows = matterRows([{ ...base, matter: 'glue-dry' }, { ...base, matter: 'tape-masking' }], ['coarse', 'fine']);
    expect([rows[0], rows[MATTER_FLOATS]]).toEqual([2, 3]);
    // (what light goes into bends it; dye in the paper, loose flakes and loose fibres are no bodies, and a bubble is the glue round it turned about)
    expect(CLEAR['glue-air'].ior * CLEAR['glue-hot'].ior).toBeCloseTo(1, 9);
    for (const m of Object.values(CLEAR)) if (m !== CLEAR['glue-air'] && m.kind !== 'dye' && m.kind !== 'chips' && m.kind !== 'wool') expect(m.ior).toBeGreaterThan(1.3);
    const hides = (id: 'glue-dry' | 'glue-wet', mm: number): number => 1 - Math.exp(-CLEAR[id].milk * mm);
    expect(hides('glue-dry', 1.5)).toBeLessThan(0.05);
    expect(hides('glue-wet', 0.4)).toBeGreaterThan(0.95);
  });

  it('what is drawn or strewn on paper has a kind of its own', () => {
    const base = { color: [1, 1, 1], transmit: 0, thicknessMm: 0.1 } as unknown as RtMaterial;
    const rows = matterRows((['ink-felt', 'ink-wax', 'glitter', 'glue-glitter'] as const).map((matter) => ({ ...base, matter })), ['coarse', 'fine']);
    expect([0, 1, 2, 3].map((i) => rows[i * MATTER_FLOATS])).toEqual([4, 5, 6, 7]);
  });

  it('is in the photo shader only', () => {
    expect(denoiseWgsl('photo')).toContain('log(alb(i))');
    expect(denoiseWgsl('live')).not.toContain('log(');
    expect(traceWgsl('photo')).toContain('bodyWalk(');
    for (const word of ['bodyWalk', 'matTex', 'fibresLet', 'struct Matter', 'meetClear', 'leaveClear', 'chipAt', 'foilSlope']) expect(traceWgsl('live')).not.toContain(word);
  });
});

describe('a bead of white glue', () => {
  /** A flat round body, 0.3 mm high, radius 2 mm. */
  const disc = (): RtMesh => {
    const rings = 12, around = 36, P = [0, 0, 0.3], N = [0, 0, 1], U = [0.3, 2], I: number[] = [];
    for (let r = 1; r <= rings; r++) for (let a = 0; a < around; a++) {
      const d = (2 * r) / rings, w = (2 * Math.PI * a) / around;
      P.push(d * Math.cos(w), d * Math.sin(w), 0.3); N.push(0, 0, 1); U.push(0.3, 2 - d);
      const at = (R: number, A: number): number => (R === 0 ? 0 : 1 + (R - 1) * around + (A % around));
      if (r > 1) I.push(at(r - 1, a), at(r, a), at(r, a + 1), at(r - 1, a), at(r, a + 1), at(r - 1, a + 1));
      else I.push(0, at(1, a), at(1, a + 1));
    }
    return { positions: new Float32Array(P), normals: new Float32Array(N), uvs: new Float32Array(U), indices: new Uint32Array(I), material: 0 };
  };
  it('bulges: highest in the middle, falling all the way to an outline that stays where it was', () => {
    const flat = disc(), m = domed(flat, flat.indices.length, WET);
    const z = (ring: number): number => m.positions[3 * (ring === 0 ? 0 : 1 + (ring - 1) * 36) + 2];
    for (let r = 1; r <= 12; r++) expect(z(r)).toBeLessThan(z(r - 1));
    expect(z(12)).toBeCloseTo(0.3, 3);
    expect(z(0) - z(12)).toBeGreaterThan(0.3);
    expect(z(0) - z(12)).toBeLessThanOrEqual(WET.highest + 1e-6);
    expect(m.normals[2]).toBeGreaterThan(0.99);
    expect(m.normals[3 * (1 + 10 * 36)]).toBeGreaterThan(0.2);
  });

  it('dries low: a film that can be seen in the middle and has no step at the outline', () => {
    const flat = disc(), top = flat.indices.length, m = domed(flat, top, DRIED), wet = domed(flat, top, WET), rim = 3 * (1 + 11 * 36) + 2;
    expect(m.positions[2]).toBeGreaterThan(0.12);
    expect(m.positions[2]).toBeLessThan(0.35);
    expect(m.positions[2]).toBeLessThan(0.6 * wet.positions[2]);
    expect(m.positions[rim]).toBeGreaterThan(0.03);
    expect(m.positions[rim]).toBeLessThan(0.12);
    expect(m.uvs![0]).toBeCloseTo(m.positions[2], 2);
  });

  it('hot glue does not shrink when it is cold', () => {
    const flat = disc(), m = domed(flat, flat.indices.length, HOT);
    expect(m.positions[3 * (1 + 11 * 36) + 2]).toBeCloseTo(0.3, 3);
    expect(m.positions[2]).toBeGreaterThan(0.6);
  });

  it('brushed out it stays flat, knows how far the outline is, and has a low rim just inside it', () => {
    const flat = disc(), m = brushedOut(flat, flat.indices.length), at = (ring: number): number => (ring === 0 ? 0 : 1 + (ring - 1) * 36);
    expect(m.positions).toEqual(flat.positions);
    for (let r = 1; r <= 12; r++) expect(m.uvs![2 * at(r) + 1]).toBeLessThan(m.uvs![2 * at(r - 1) + 1]);
    expect(m.uvs![2 * at(12) + 1]).toBe(0);
    expect(m.normals[2]).toBeGreaterThan(0.99);
    let steep = 0;
    for (let i = 0; i < m.normals.length; i += 3) steep = Math.max(steep, Math.hypot(m.normals[i], m.normals[i + 1]) / m.normals[i + 2]);
    expect(steep).toBeGreaterThan(0.05);
    expect(steep).toBeLessThan(0.7);
  });
});

describe('the bare band along a tear', () => {
  const red: V3 = [0.4, 0.05, 0.05], white: V3 = [0.8, 0.8, 0.8];
  const at = (e: number, front: number, back: number, dyed: boolean): { c: V3; bare: number } => { const c: V3 = [...red]; return { bare: tornBand(c, white, e, front, back, dyed), c }; };
  it('printed paper shows its core past the end of the skin, and its print before it', () => {
    expect(at(1, 0.5, 0, false)).toEqual({ c: red, bare: 0 });
    const out = at(0.3, -0.5, 0, false);
    expect(out.bare).toBe(1);
    out.c.forEach((v, i) => expect(v).toBeCloseTo(white[i], 6));
  });
  it('where the back came away the print runs to the edge', () => {
    for (const dyed of [true, false]) expect(at(0.1, -0.5, 1, dyed)).toEqual({ c: red, bare: 0 });
  });
  it('dyed paper is only a little paler, most at the outline', () => {
    const rim = at(0, -0.6, 0, true).c, inside = at(0.4, -0.2, 0, true).c;
    expect(rim[1]).toBeGreaterThan(inside[1]);
    expect(inside[1]).toBeGreaterThan(red[1]);
    expect(rim[0] - rim[1]).toBeGreaterThan(0.8 * (red[0] - red[1]) - 0.05);
  });
});

describe('what shiny things mirror in a photo', () => {
  it('is there in a photo only, and only for what a sharp mirror sends on', () => {
    expect(traceWgsl('live')).not.toMatch(/gleam/i);
    const photo = traceWgsl('photo');
    expect(photo).toContain('gleam = min(vec3f(1.0), gMirror');
    expect(photo.match(/gleamL\(/g)).toHaveLength(2); // (what it is, and one place that asks)
    // (the room's own direction: on a page that stands the ray is in the page's)
    expect(photo).toContain('sky += gleam * gleamL(oW, dW)');
    expect(traceWgsl('photo', new Set(NEEDS.filter((n) => n !== 'leaf')))).toContain('sky += gleam * gleamL(o, d)');
  });
});

describe('the page on the back of a newspaper', () => {
  const share = (f: (x: number, y: number) => number): number => { let n = 0, k = 0; for (let y = 0; y < 60; y += 0.2) for (let x = 0; x < 44; x += 0.1) (n += f(x, y)), k++; return n / k; };
  it('shows through thin printed paper, and only there', () => {
    const news = backPage({ id: 'newspaper', showThrough: 0.22 }, 0.07, [120, 40])!;
    expect(1 - share(news)).toBeGreaterThan(0.02);
    expect(1 - share(news)).toBeLessThan(0.12);
    for (let i = 0; i < 4000; i++) { const v = news(i * 0.013, i * 0.031); expect(v).toBeGreaterThanOrEqual(1 - 0.22 * 0.9 - 1e-6); expect(v).toBeLessThanOrEqual(1); }
    expect(backPage({ id: 'printer', showThrough: 0.22 }, 0.1, [120, 40])).toBeNull();
    expect(backPage({ id: 'newspaper', showThrough: 0 }, 0.07, [120, 40])).toBeNull();
  });
  it('is lines of marks with space between, the same every time', () => {
    const line = (y: number): number => { let n = 0; for (let x = 0; x < 44; x += 0.05) n += pageInk(x, y, 0.1); return n; };
    let empty = 0; for (let y = 0; y < 96; y += 0.2) if (line(y) === 0) empty++;
    expect(empty / 480).toBeGreaterThan(0.15); // (the space between lines)
    expect(line(4.5)).toBe(line(4.5));
  });
  it('has a headline in every column, and repeats like the page of Standard', () => {
    const row = (col: number, y: number): number => { let n = 0; for (let x = 0; x < 20; x += 0.05) n += pageInk(col * 48 + x, y, 0.1); return n; };
    // (letters of a headline are 3.4 mm high: some line of the page has ink over more than 3 mm without a gap)
    for (const col of [0, 1]) { let run = 0, most = 0; for (let y = 0; y < 96; y += 0.1) (run = row(col, y) > 0 ? run + 0.1 : 0), (most = Math.max(most, run)); expect(most).toBeGreaterThan(3); }
    expect(pageInk(10.2 + 96, 4.5 - 96, 0.1)).toBeCloseTo(pageInk(10.2, 4.5, 0.1), 6);
  });
});

describe('an edge under clear glue', () => {
  it('still shades the card: light from the skin has to get down past what stands in the glue', () => {
    const photo = traceWgsl('photo');
    expect(photo).toContain('bed = vec4f(e.p, over.deep)');
    expect(photo).toContain('solidBelow(bed.xyz');
    expect(traceWgsl('live')).not.toContain('solidBelow');
  });

  it('hot glue is a lens for the light of the paper under it, in photos only, and says so for the lamp, the room and the light that is thrown on', () => {
    const photo = traceWgsl('photo');
    expect(photo).toContain('q.light * open * lensed');
    expect(photo).toContain('thr *= lensed');
    for (const word of ['lensLight', 'lensed', 'LENS_WALL']) expect(traceWgsl('live')).not.toContain(word);
    // a card without glue must not pay for it, and has to know what `lensed` is all the same
    const bare = traceWgsl('photo', new Set());
    expect(bare).not.toContain('lensed = lensLight(');
    expect(bare).toContain('var<private> lensed: f32 = 1.0');
  });});

describe('glitter card', () => {
  it('is dyed flakes with undyed ones among them, and none gives back more light than it gets', () => {
    const photo = traceWgsl('photo');
    expect(photo).toContain('s.R = cardGlow(k, dye, bare)');
    expect(photo).toContain('c * min(1.0, 0.95 / max(c.x, max(c.y, c.z)))');
    expect(photo).toContain('chipMirrors(select(dye, vec3f(0.92), bare)');
    expect(traceWgsl('live')).not.toContain('cardGlow');
  });
});
