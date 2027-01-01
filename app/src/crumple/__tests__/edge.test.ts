import { beforeAll, describe, expect, it } from 'vitest';
import { defaultOptions, describePlan, exportProject, planExport, type ExportChoice } from '../../export/choices';
import { createProject, createShapeLayer } from '../../model/factory';
import { foldCard } from '../../model/pages';
import type { Project } from '../../model/types';
import { normalizeProject } from '../../project/zip';
import { layoutOf } from '../../render/capture/caps';
import { forFile, shapeCut, wavyEdge } from '../../render/edgeWarp';
import { RENDER_PROGRAMS } from '../../render/Renderer';
import { creaseMeta } from '../apply';
import { bakeSheet, type CreaseRim } from '../bake';
import { creaseEdge, edgeOf, OUT_MM } from '../edge';
import { decodeSheet, encodeSheet, type CreaseSheet } from '../format';
import { startBake } from '../maps';
import { CREASE_MIME, cutOut, straightEdge } from '../record';
import { makeSheet } from '../sim';

/** A sheet whose edges have come in by a wave of up to 2 mm, a corner standing up 6 mm. */
const crumpled = (w: number, h: number): Required<Omit<CreaseSheet, 'ruled' | 'feel'>> => {
  const s = makeSheet(w, h, 4, 1), N = s.mat.length / 2, n = s.bend.length / 4;
  const off = new Float32Array(N * 2), z = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const x = s.mat[i * 2], y = s.mat[i * 2 + 1], wave = 1 + Math.sin(x / 9 + y / 7);
    off[i * 2] = (-x / (w / 2)) * wave;
    off[i * 2 + 1] = (-y / (h / 2)) * wave;
    z[i] = 1 + 5 * Math.max(0, x / w + y / h - 0.6) * 2.5;
  }
  return { ...s, z, off, peak: new Float32Array(n), rest: new Float32Array(n), core: { w: 1, h: 1, data: new Uint8Array(1) } };
};
const W = 127, H = 177.8;
let sheet: Required<Omit<CreaseSheet, 'ruled' | 'feel'>>, rim: CreaseRim;
beforeAll(() => {
  sheet = crumpled(W, H);
  rim = bakeSheet(sheet, 2).rim!;
});

describe('the outline of a crumpled card', () => {
  it('is kept in the sheet; a sheet from before reads as it was, with a straight edge', () => {
    const t = decodeSheet(encodeSheet(sheet));
    sheet.off.forEach((v, i) => expect(Math.abs(t.off![i] - v)).toBeLessThan(0.002));
    const { off: _, ...old } = sheet;
    const u = decodeSheet(encodeSheet(old));
    expect(u.off).toBeUndefined();
    expect(u.z).toEqual(t.z);
    expect(bakeSheet(u, 2).rim).toBeUndefined();
    expect(bakeSheet(t, 2).rim).toBeDefined();
  });

  it('never leaves the flat card, leaves the middle alone, and the way back is the way there', () => {
    for (const [fx, fy, up] of [[false, false, 1], [true, false, -1], [false, true, -1]] as const) {
      const e = edgeOf('k', W, H, [{ rim, relief: 1 }], fx, fy, up);
      for (let t = 0; t <= 1; t += 0.02)
        for (const [x, y] of [[t * W, 0], [t * W, H], [0, t * H], [W, t * H]]) {
          const [dx, dy] = e.shift(x, y);
          expect(x + dx).toBeGreaterThanOrEqual(-1e-4);
          expect(x + dx).toBeLessThanOrEqual(W + 1e-4);
          expect(y + dy).toBeGreaterThanOrEqual(-1e-4);
          expect(y + dy).toBeLessThanOrEqual(H + 1e-4);
        }
      expect(e.shift(W / 2, H / 2)).toEqual([0, 0]);
      expect(e.reach(40, 40, 80, 130)).toBe(0);
      expect(e.reach(0, 0, W, H)).toBeGreaterThan(1);
      const { width: w, height: h, data } = e.back;
      let worst = 0;
      for (let j = 0; j < h; j += 3) for (let i = 0; i < w; i += 3) {
        const x = ((i + 0.5) * (W + 2 * OUT_MM)) / w - OUT_MM, y = ((j + 0.5) * (H + 2 * OUT_MM)) / h - OUT_MM, o = (j * w + i) * 4;
        const qx = x + data[o], qy = y + data[o + 1];
        if (qx < 0 || qy < 0 || qx > W || qy > H) continue;
        const [dx, dy] = e.shift(qx, qy);
        worst = Math.max(worst, Math.hypot(qx + dx - x, qy + dy - y));
      }
      expect(worst).toBeLessThan(0.1);
    }
  });

  it('a card that is smoothed more gets nearer to its flat outline; the other side of the leaf is its mirror', () => {
    const e = edgeOf('a', W, H, [{ rim, relief: 1 }]), s = edgeOf('b', W, H, [{ rim, relief: 0.5 }]);
    expect(s.reach(0, 0, W, H)).toBeLessThan(e.reach(0, 0, W, H) * 0.6);
    const m = edgeOf('c', W, H, [{ rim, relief: 1 }], true);
    for (const y of [20, 90, 150]) {
      expect(m.shift(0, y)[0]).toBeCloseTo(-e.shift(W, y)[0], 3);
      expect(m.shift(0, y)[1]).toBeCloseTo(e.shift(W, y)[1], 3);
    }
  });

  it('a steep fold at the edge is drawn open, so that the edge stays one line', () => {
    const steep: CreaseRim = { ...rim, data: rim.data.slice() };
    for (let i = 0; i < steep.width * steep.height; i++) steep.data[i * 3] = i % steep.width < 6 && Math.floor(i / steep.width) > 100 ? 4 : 0;
    const e = edgeOf('d', W, H, [{ rim: steep, relief: 1 }]);
    let last = -1;
    for (let y = 20; y < 100; y += 0.25) {
      const [, dy] = e.shift(0, y);
      expect(y + dy).toBeGreaterThan(last);
      last = y + dy;
    }
  });
});

describe('who gets the wavy edge', () => {
  let card: Project;
  beforeAll(async () => {
    await startBake('cr_edge', new Blob([encodeSheet(sheet) as Uint8Array<ArrayBuffer>], { type: CREASE_MIME }));
    const p = createProject();
    p.canvas = { ...p.canvas, dpi: 300, widthPx: 1500, heightPx: 2100 };
    p.layers = [createShapeLayer(p, 'star')];
    p.assets = { cr_edge: creaseMeta('cr_edge', 1) };
    card = { ...p, crease: { v: 1, sheets: ['cr_edge'], relief: 1, page: 'front', at: {} } as unknown as Project['crease'] };
  });
  const bare = (p: Project): Project => ({ ...p, finish: { ...p.finish, showSurface: false } });
  const table = (p: Project): Project => ({ ...p, finish: { ...p.finish, showSurface: true } });

  it('an ordinary card has none, compiles nothing for it and is not copied', () => {
    const p = { ...card, crease: undefined };
    expect(wavyEdge(p)).toBeNull();
    expect(forFile(p)).toBe(p);
    expect(cutOut(p)).toBe(p);
    expect(straightEdge(p)).toBe(p);
    expect(RENDER_PROGRAMS.filter((r) => /crease|bent/.test(r[0]))).toEqual([]);
    for (const c of ['send', 'post', 'home', 'photo', 'shop', 'picture'] as ExportChoice[]) expect('crease' in exportProject({ ...createProject() }, c, defaultOptions(c, createProject()))).toBe(false);
  });

  it('on the table it is made in the picture, alone when the picture is laid down', () => {
    expect(wavyEdge(table(card))?.in).toBe('scene');
    expect(wavyEdge(bare(card))?.in).toBe('sheet');
    expect(creaseEdge(card)).toBe(creaseEdge({ ...card }));
    expect(wavyEdge(straightEdge(table(card)))).toBeNull();
  });

  it('a file: wavy on the table, straight alone, see-through when it was asked for', () => {
    expect(forFile(table(card)).crease!.edge).toBeUndefined();
    expect(forFile(bare(card)).crease!.edge).toBe('straight');
    expect(forFile(bare(card))).not.toBe(card);
    expect(forFile(cutOut(bare(card))).crease!.edge).toBe('cut');
  });

  it('what is printed is always straight; a picture is wavy', () => {
    for (const c of ['home', 'photo', 'shop'] as const) {
      expect(planExport(table(card), c, defaultOptions(c, card)).project.crease!.edge).toBe('straight');
      const pages = planExport(foldCard(card, 'side'), c, defaultOptions(c, foldCard(card, 'side')));
      for (const p of [pages.project, ...Object.values(pages.faces ?? {})]) if (p.crease) expect(p.crease.edge).toBe('straight');
    }
    expect(planExport(card, 'home', { ...defaultOptions('home', card), make: 'kit' }).project.crease!.edge).toBe('straight');
    expect(planExport(card, 'send', defaultOptions('send', card)).project.crease!.edge).toBeUndefined();
    const png = planExport(card, 'picture', { ...defaultOptions('picture', card), table: false });
    expect(png.project.crease!.edge).toBe('cut');
    expect(describePlan(card, png)).toContain('see-through beyond its wavy edge');
    const jpeg = planExport(card, 'picture', { ...defaultOptions('picture', card), table: false, format: 'jpeg' });
    expect(forFile(jpeg.project).crease!.edge).toBe('straight');
    const inside = planExport(foldCard(card, 'side'), 'picture', { ...defaultOptions('picture', card), pages: 'spread' });
    for (const p of inside.spread!.pages) expect(p.crease!.edge).toBe('straight');
  });

  it('a card with a shape and nothing around it: wavy along its own outline too, made in the picture, which stays see-through around it', () => {
    const heart: Project = { ...card, background: { ...card.background, shape: { v: 1, kind: 'heart' } } };
    expect(layoutOf(bare(heart)).surround).toBe('cut');
    const w = wavyEdge(bare(heart));
    expect(w?.in).toBe('scene');
    const cut = shapeCut(heart)!, e = w!.edge;
    let x = 0;
    while (cut.inside(x, 90) < 0) x += 0.2;
    expect(Math.hypot(...e.shift(x + 0.5, 90))).toBeGreaterThan(0.05);
    expect(e.shift(0.5, 2)).toEqual([0, 0]);
    // (the same outline as on the table and in 3D paper)
    expect(e).toBe(wavyEdge(table(heart))!.edge);
    const alone = bare(heart);
    expect(forFile(alone)).toBe(alone);
    const png = planExport(heart, 'picture', { ...defaultOptions('picture', heart), table: false });
    expect(wavyEdge(png.project)?.in).toBe('scene');
  });

  it('a card with a shape: wavy along its own outline on the table, as in 3D paper; straight with pieces over its edge and in print', () => {
    const heart: Project = { ...card, background: { ...card.background, shape: { v: 1, kind: 'heart' } } };
    const w = wavyEdge(table(heart));
    expect(w?.in).toBe('scene');
    const cut = shapeCut(heart)!, e = w!.edge, Wm = (1500 * 25.4) / 300;
    // (along the middle row: the place where the heart's side is, and the rectangle's edge, which is table now)
    let x = 0;
    while (cut.inside(x, 90) < 0) x += 0.2;
    expect(Math.hypot(...e.shift(x + 0.5, 90))).toBeGreaterThan(0.05);
    expect(e.shift(0.5, 2)).toEqual([0, 0]);
    expect(e.key).not.toBe(wavyEdge(table(card))!.edge.key);
    const over = { ...table(heart), background: { ...heart.background, overEdge: 'out' as const }, layers: [{ ...card.layers[0], transform: { ...card.layers[0].transform, x: -100 } }] };
    expect(wavyEdge(over)).toBeNull();
    expect(wavyEdge({ ...over, finish: { ...over.finish, showSurface: false } })).toBeNull();
    for (const c of ['home', 'photo', 'shop'] as const) expect(wavyEdge(planExport(table(heart), c, defaultOptions(c, heart)).project)).toBeNull();
    expect(Wm).toBeGreaterThan(x);
  });

  it('is never written into the card file', () => {
    expect('edge' in normalizeProject(JSON.parse(JSON.stringify(cutOut(card)))).crease!).toBe(false);
  });
});
